from celery import Celery

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "devdesk",
    broker=settings.resolve_celery_broker_url(),
    backend=settings.resolve_celery_result_backend(),
    include=["app.workers.document_tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_soft_time_limit=settings.CELERY_TASK_SOFT_TIME_LIMIT_SECONDS,
    task_time_limit=settings.CELERY_TASK_TIME_LIMIT_SECONDS,
    broker_connection_retry_on_startup=True,
    result_expires=3600,
    beat_schedule={
        "reconcile-documents-and-storage-every-minute": {
            "task": "app.workers.document_tasks.reconcile_documents_and_storage",
            "schedule": 60.0,
        },
    },
)
