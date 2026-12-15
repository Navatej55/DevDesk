import io
import uuid
from unittest.mock import MagicMock, patch

import pytest
from botocore.exceptions import ClientError

from app.core.config import Settings
from app.services.storage_service import StorageError, StorageService


def test_s3_settings_defaults_and_empty_string_normalization() -> None:
    """Empty S3_ENDPOINT_URL / key strings normalize to None for standard AWS S3."""
    settings = Settings(
        S3_ENDPOINT_URL="",
        S3_ACCESS_KEY_ID="   ",
        S3_SECRET_ACCESS_KEY="",
        S3_BUCKET_NAME=" devdesk-docs ",
        S3_REGION=" ap-south-1 ",
    )
    assert settings.S3_ENDPOINT_URL is None
    assert settings.S3_ACCESS_KEY_ID is None
    assert settings.S3_SECRET_ACCESS_KEY is None
    assert settings.S3_BUCKET_NAME == "devdesk-docs"
    assert settings.S3_REGION == "ap-south-1"


def test_boto3_client_omits_optional_endpoint_and_uses_profile_when_keys_unset() -> None:
    """Standard AWS S3 client omits endpoint_url and static keys when unset."""
    with patch("app.services.storage_service.boto3.client") as mock_boto_client:
        mock_s3 = MagicMock()
        mock_boto_client.return_value = mock_s3

        service = StorageService(
            bucket_name="devdesk-docs",
            region_name="ap-south-1",
            endpoint_url="",
            aws_access_key_id="",
            aws_secret_access_key="",
        )
        client = service._get_client()
        assert client is mock_s3

        _, kwargs = mock_boto_client.call_args
        assert kwargs["service_name"] == "s3"
        assert kwargs["region_name"] == "ap-south-1"
        assert kwargs["config"].signature_version == "s3v4"
        assert kwargs["config"].s3 == {"addressing_style": "virtual"}
        assert "endpoint_url" not in kwargs
        assert "aws_access_key_id" not in kwargs
        assert "aws_secret_access_key" not in kwargs


def test_build_document_key_sanitizes_traversal_and_special_chars() -> None:
    """Document keys scope by organization and strip directory traversal."""
    org_id = uuid.uuid4()
    doc_id = uuid.uuid4()
    key = StorageService.build_document_key(
        org_id,
        doc_id,
        "../../secrets/Auth Architecture (v2).pdf",
    )
    assert key.startswith(f"orgs/{org_id}/documents/{doc_id}/")
    assert ".." not in key
    assert key.endswith("Auth_Architecture_v2_.pdf")


@pytest.mark.asyncio
async def test_storage_service_upload_download_delete_presign_and_head() -> None:
    """Verify async StorageService operations with a mocked boto3 client."""
    mock_client = MagicMock()
    mock_client.put_object.return_value = {"ETag": '"abc123"'}
    mock_client.get_object.return_value = {"Body": io.BytesIO(b"pdf-bytes")}
    mock_client.generate_presigned_url.return_value = (
        "https://devdesk-docs.s3.ap-south-1.amazonaws.com/signed-url"
    )

    service = StorageService(
        bucket_name="devdesk-docs",
        region_name="ap-south-1",
        client=mock_client,
    )

    assert await service.verify_bucket_access() is True
    mock_client.head_bucket.assert_called_once_with(Bucket="devdesk-docs")

    info = await service.upload_bytes(
        "/orgs/1/docs/spec.pdf",
        b"pdf-bytes",
        content_type="application/pdf",
        metadata={"org_id": "1"},
    )
    assert info.bucket == "devdesk-docs"
    assert info.key == "orgs/1/docs/spec.pdf"
    assert info.size_bytes == 9
    assert info.etag == "abc123"
    mock_client.put_object.assert_called_once_with(
        Bucket="devdesk-docs",
        Key="orgs/1/docs/spec.pdf",
        Body=b"pdf-bytes",
        ContentType="application/pdf",
        Metadata={"org_id": "1"},
    )

    content = await service.download_bytes("orgs/1/docs/spec.pdf")
    assert content == b"pdf-bytes"

    url = await service.generate_presigned_download_url(
        "orgs/1/docs/spec.pdf",
        expires_in=120,
        filename="auth spec.pdf",
    )
    assert url.startswith("https://devdesk-docs.s3.ap-south-1.amazonaws.com/")
    mock_client.generate_presigned_url.assert_called_once_with(
        ClientMethod="get_object",
        Params={
            "Bucket": "devdesk-docs",
            "Key": "orgs/1/docs/spec.pdf",
            "ResponseContentDisposition": 'attachment; filename="auth_spec.pdf"',
        },
        ExpiresIn=120,
    )

    await service.delete_object("orgs/1/docs/spec.pdf")
    mock_client.delete_object.assert_called_once_with(
        Bucket="devdesk-docs",
        Key="orgs/1/docs/spec.pdf",
    )


@pytest.mark.asyncio
async def test_storage_service_maps_client_errors_and_rejects_bad_keys() -> None:
    """ClientError and invalid keys/TTLs surface as clean StorageError exceptions."""
    mock_client = MagicMock()
    mock_client.head_bucket.side_effect = ClientError(
        {"Error": {"Code": "403", "Message": "Forbidden"}},
        "HeadBucket",
    )
    mock_client.get_object.side_effect = ClientError(
        {"Error": {"Code": "NoSuchKey", "Message": "Not Found"}},
        "GetObject",
    )

    service = StorageService(
        bucket_name="devdesk-docs",
        region_name="ap-south-1",
        client=mock_client,
    )

    with pytest.raises(StorageError) as bucket_exc:
        await service.verify_bucket_access()
    assert bucket_exc.value.code == "403"

    with pytest.raises(StorageError) as get_exc:
        await service.download_bytes("orgs/1/missing.pdf")
    assert get_exc.value.code == "NoSuchKey"

    with pytest.raises(StorageError):
        await service.upload_bytes("../escape.pdf", b"bad")

    with pytest.raises(StorageError):
        await service.generate_presigned_download_url("orgs/1/doc.pdf", expires_in=99999)
