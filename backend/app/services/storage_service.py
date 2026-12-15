import asyncio
import logging
import re
import uuid
from dataclasses import dataclass
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import get_settings

logger = logging.getLogger("devdesk.storage")

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


class StorageError(RuntimeError):
    """Domain exception raised when an object storage operation fails."""

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class StoredObjectInfo:
    """Metadata describing an uploaded object in S3."""

    bucket: str
    key: str
    size_bytes: int
    content_type: str
    etag: str | None = None


class StorageService:
    """Provider-neutral S3 storage service defaulting to standard AWS S3."""

    def __init__(
        self,
        *,
        bucket_name: str | None = None,
        region_name: str | None = None,
        endpoint_url: str | None = None,
        aws_access_key_id: str | None = None,
        aws_secret_access_key: str | None = None,
        presigned_expire_seconds: int | None = None,
        client: Any | None = None,
    ) -> None:
        settings = get_settings()
        self.bucket_name = (bucket_name if bucket_name is not None else settings.S3_BUCKET_NAME).strip()
        self.region_name = (region_name if region_name is not None else settings.S3_REGION).strip()
        raw_endpoint = endpoint_url if endpoint_url is not None else settings.S3_ENDPOINT_URL
        self.endpoint_url = raw_endpoint.strip() if isinstance(raw_endpoint, str) and raw_endpoint.strip() else None

        raw_key = aws_access_key_id if aws_access_key_id is not None else settings.S3_ACCESS_KEY_ID
        raw_secret = aws_secret_access_key if aws_secret_access_key is not None else settings.S3_SECRET_ACCESS_KEY
        self._aws_access_key_id = raw_key.strip() if isinstance(raw_key, str) and raw_key.strip() else None
        self._aws_secret_access_key = raw_secret.strip() if isinstance(raw_secret, str) and raw_secret.strip() else None

        self.presigned_expire_seconds = (
            presigned_expire_seconds
            if presigned_expire_seconds is not None
            else settings.S3_PRESIGNED_URL_EXPIRE_SECONDS
        )
        self._client = client

    def _get_client(self) -> Any:
        """Lazily build and cache a configured boto3 S3 client."""
        if self._client is None:
            if not self.bucket_name:
                raise StorageError("S3_BUCKET_NAME must be configured.")
            if not self.region_name:
                raise StorageError("S3_REGION must be configured.")

            s3_config = (
                Config(signature_version="s3v4")
                if self.endpoint_url
                else Config(
                    signature_version="s3v4",
                    s3={"addressing_style": "virtual"},
                )
            )
            client_kwargs: dict[str, Any] = {
                "service_name": "s3",
                "region_name": self.region_name,
                "config": s3_config,
            }
            if self.endpoint_url:
                client_kwargs["endpoint_url"] = self.endpoint_url
            if self._aws_access_key_id and self._aws_secret_access_key:
                client_kwargs["aws_access_key_id"] = self._aws_access_key_id
                client_kwargs["aws_secret_access_key"] = self._aws_secret_access_key

            self._client = boto3.client(**client_kwargs)
        return self._client

    @staticmethod
    def _normalize_key(key: str) -> str:
        normalized = key.strip().lstrip("/")
        if not normalized or ".." in normalized.split("/"):
            raise StorageError("Invalid object storage key.")
        return normalized

    @staticmethod
    def build_document_key(
        org_id: uuid.UUID,
        document_id: uuid.UUID,
        filename: str,
    ) -> str:
        """Build a tenant-isolated S3 object key with a sanitized filename."""
        base = filename.replace("\\", "/").split("/")[-1].strip() or "document"
        safe_name = _SAFE_FILENAME_RE.sub("_", base).strip("._") or "document"
        return f"orgs/{org_id}/documents/{document_id}/{safe_name[:180]}"

    def _verify_bucket_access_sync(self) -> bool:
        try:
            self._get_client().head_bucket(Bucket=self.bucket_name)
            return True
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code")
            logger.warning(
                "S3 bucket access check failed for bucket '%s': %s",
                self.bucket_name,
                error_code,
            )
            raise StorageError(
                f"Unable to access S3 bucket '{self.bucket_name}'.",
                code=error_code,
            ) from exc
        except BotoCoreError as exc:
            logger.warning("S3 client error during bucket access check: %s", exc)
            raise StorageError("Object storage client error during bucket check.") from exc

    async def verify_bucket_access(self) -> bool:
        """Verify that the configured S3 bucket exists and is reachable."""
        return await asyncio.to_thread(self._verify_bucket_access_sync)

    def _upload_bytes_sync(
        self,
        key: str,
        data: bytes,
        content_type: str,
        metadata: dict[str, str] | None,
    ) -> StoredObjectInfo:
        normalized_key = self._normalize_key(key)
        put_kwargs: dict[str, Any] = {
            "Bucket": self.bucket_name,
            "Key": normalized_key,
            "Body": data,
            "ContentType": content_type,
        }
        if metadata:
            put_kwargs["Metadata"] = metadata

        try:
            response = self._get_client().put_object(**put_kwargs)
            etag = response.get("ETag")
            return StoredObjectInfo(
                bucket=self.bucket_name,
                key=normalized_key,
                size_bytes=len(data),
                content_type=content_type,
                etag=etag.strip('"') if isinstance(etag, str) else None,
            )
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code")
            logger.warning("S3 put_object failed for key '%s': %s", normalized_key, error_code)
            raise StorageError("Failed to upload object to S3.", code=error_code) from exc
        except BotoCoreError as exc:
            logger.warning("S3 client error uploading key '%s': %s", normalized_key, exc)
            raise StorageError("Object storage client error during upload.") from exc

    async def upload_bytes(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
        metadata: dict[str, str] | None = None,
    ) -> StoredObjectInfo:
        """Upload raw bytes to a private S3 object."""
        return await asyncio.to_thread(
            self._upload_bytes_sync,
            key,
            data,
            content_type,
            metadata,
        )

    def _download_bytes_sync(self, key: str) -> bytes:
        normalized_key = self._normalize_key(key)
        try:
            response = self._get_client().get_object(
                Bucket=self.bucket_name,
                Key=normalized_key,
            )
            body = response["Body"]
            try:
                return bytes(body.read())
            finally:
                body.close()
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code")
            logger.warning("S3 get_object failed for key '%s': %s", normalized_key, error_code)
            raise StorageError("Failed to download object from S3.", code=error_code) from exc
        except BotoCoreError as exc:
            logger.warning("S3 client error downloading key '%s': %s", normalized_key, exc)
            raise StorageError("Object storage client error during download.") from exc

    async def download_bytes(self, key: str) -> bytes:
        """Download an object's bytes from S3."""
        return await asyncio.to_thread(self._download_bytes_sync, key)

    def _delete_object_sync(self, key: str) -> None:
        normalized_key = self._normalize_key(key)
        try:
            self._get_client().delete_object(
                Bucket=self.bucket_name,
                Key=normalized_key,
            )
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code")
            logger.warning("S3 delete_object failed for key '%s': %s", normalized_key, error_code)
            raise StorageError("Failed to delete object from S3.", code=error_code) from exc
        except BotoCoreError as exc:
            logger.warning("S3 client error deleting key '%s': %s", normalized_key, exc)
            raise StorageError("Object storage client error during deletion.") from exc

    async def delete_object(self, key: str) -> None:
        """Delete an object from S3."""
        await asyncio.to_thread(self._delete_object_sync, key)

    def _generate_presigned_download_url_sync(
        self,
        key: str,
        expires_in: int | None,
        filename: str | None,
    ) -> str:
        normalized_key = self._normalize_key(key)
        ttl = expires_in if expires_in is not None else self.presigned_expire_seconds
        if ttl < 1 or ttl > 3600:
            raise StorageError("Presigned URL expiration must be between 1 and 3600 seconds.")

        params: dict[str, Any] = {
            "Bucket": self.bucket_name,
            "Key": normalized_key,
        }
        if filename:
            safe_disp = _SAFE_FILENAME_RE.sub("_", filename.strip()) or "document"
            params["ResponseContentDisposition"] = f'attachment; filename="{safe_disp}"'

        try:
            return str(
                self._get_client().generate_presigned_url(
                    ClientMethod="get_object",
                    Params=params,
                    ExpiresIn=ttl,
                )
            )
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code")
            logger.warning(
                "S3 generate_presigned_url failed for key '%s': %s",
                normalized_key,
                error_code,
            )
            raise StorageError("Failed to generate presigned download URL.", code=error_code) from exc
        except BotoCoreError as exc:
            logger.warning("S3 client error generating presigned URL for '%s': %s", normalized_key, exc)
            raise StorageError("Object storage client error generating presigned URL.") from exc

    async def generate_presigned_download_url(
        self,
        key: str,
        *,
        expires_in: int | None = None,
        filename: str | None = None,
    ) -> str:
        """Generate a temporary presigned GET URL for private browser download."""
        return await asyncio.to_thread(
            self._generate_presigned_download_url_sync,
            key,
            expires_in,
            filename,
        )
