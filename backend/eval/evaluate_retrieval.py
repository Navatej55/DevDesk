"""Benchmark script comparing Vector-only, FTS-only, and Hybrid RRF retrieval.

Usage (from backend/):
    .\\.venv\\Scripts\\python.exe -m eval.evaluate_retrieval
"""

import asyncio
import json
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import delete

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.document import Document, DocumentChunk, DocumentStatus
from app.models.organization import Membership, MembershipRole, Organization
from app.models.project import Project
from app.models.user import User
from app.services.ai import get_embedding_provider
from app.services.retrieval_service import RetrievalService

EVAL_DIR = Path(__file__).resolve().parent
DATASET_PATH = EVAL_DIR / "dataset.json"
RESULTS_PATH = EVAL_DIR / "latest_results.json"

K_VALUES = (1, 3, 5)


def _compute_metrics(
    ranked_chunk_keys: list[str],
    expected_keys: set[str],
) -> dict[str, float]:
    metrics: dict[str, float] = {}
    for k in K_VALUES:
        top_slice = set(ranked_chunk_keys[:k])
        hits = len(top_slice & expected_keys)
        metrics[f"recall@{k}"] = hits / len(expected_keys) if expected_keys else 0.0

    mrr = 0.0
    for idx, key in enumerate(ranked_chunk_keys[:5], start=1):
        if key in expected_keys:
            mrr = 1.0 / idx
            break
    metrics["mrr@5"] = mrr
    return metrics


def _aggregate_method_metrics(per_query: list[dict[str, float]]) -> dict[str, float]:
    if not per_query:
        return {**{f"recall@{k}": 0.0 for k in K_VALUES}, "mrr@5": 0.0}
    n = len(per_query)
    agg: dict[str, float] = {}
    for metric_key in [*(f"recall@{k}" for k in K_VALUES), "mrr@5"]:
        agg[metric_key] = round(sum(row[metric_key] for row in per_query) / n, 4)
    return agg


async def run_evaluation() -> dict[str, Any]:
    settings = get_settings()
    dataset = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    embedding_provider = get_embedding_provider(settings)

    run_suffix = uuid.uuid4().hex[:8]
    eval_user_id = uuid.uuid4()
    eval_org_id = uuid.uuid4()

    chunk_entries: list[dict[str, Any]] = []
    for doc_idx, doc in enumerate(dataset["documents"]):
        for chunk_idx, chunk in enumerate(doc["chunks"]):
            chunk_entries.append(
                {
                    "doc_idx": doc_idx,
                    "chunk_idx": chunk_idx,
                    "doc_key": doc["doc_key"],
                    "chunk_key": chunk["chunk_key"],
                    "content": chunk["content"],
                    "page_number": chunk.get("page_number"),
                    "page_end": chunk.get("page_end"),
                }
            )

    print(
        f"Embedding {len(chunk_entries)} evaluation chunks using "
        f"{embedding_provider.provider_name}/{embedding_provider.model_name} "
        f"(dim={embedding_provider.dimension})..."
    )
    doc_embeddings = await embedding_provider.embed_documents(
        [item["content"] for item in chunk_entries]
    )

    questions = dataset["questions"]
    print(f"Embedding {len(questions)} benchmark queries (RETRIEVAL_QUERY)...")
    query_embeddings: list[list[float]] = []
    for idx, q in enumerate(questions, start=1):
        q_emb = await embedding_provider.embed_query(q["question"])
        query_embeddings.append(q_emb)
        if idx % 12 == 0:
            print(f"  Embedded {idx}/{len(questions)} queries...")

    chunk_id_to_key: dict[uuid.UUID, str] = {}

    async with AsyncSessionLocal() as db:
        try:
            user = User(
                id=eval_user_id,
                email=f"eval-{run_suffix}@devdesk.local",
                full_name="DevDesk Retrieval Evaluator",
                hashed_password=hash_password("EvalOnlyPassword123!"),
                is_active=True,
            )
            org = Organization(
                id=eval_org_id,
                name=f"EvalOrg {run_suffix}",
                slug=f"eval-org-{run_suffix}",
            )
            membership = Membership(
                user_id=eval_user_id,
                organization_id=eval_org_id,
                role=MembershipRole.OWNER.value,
            )
            db.add_all([user, org, membership])
            await db.flush()

            project_id_by_key: dict[str, uuid.UUID] = {}
            for proj in dataset["projects"]:
                proj_obj = Project(
                    organization_id=eval_org_id,
                    name=proj["name"],
                    key=proj["key"],
                    description=proj["description"],
                )
                db.add(proj_obj)
                await db.flush()
                project_id_by_key[proj["key"]] = proj_obj.id

            doc_id_by_key: dict[str, uuid.UUID] = {}
            for doc in dataset["documents"]:
                doc_id = uuid.uuid4()
                doc_obj = Document(
                    id=doc_id,
                    organization_id=eval_org_id,
                    project_id=project_id_by_key.get(doc.get("project_key")),
                    title=doc["title"],
                    file_key=f"eval/{run_suffix}/{doc['doc_key']}.md",
                    mime_type="text/markdown",
                    file_size_bytes=sum(len(c["content"].encode("utf-8")) for c in doc["chunks"]),
                    status=DocumentStatus.INDEXED.value,
                    processing_version=1,
                    chunk_count=len(doc["chunks"]),
                    indexed_at=datetime.now(timezone.utc),
                    embedding_provider=embedding_provider.provider_name,
                    embedding_model=embedding_provider.model_name,
                    embedding_dimension=embedding_provider.dimension,
                    uploaded_by=eval_user_id,
                )
                db.add(doc_obj)
                await db.flush()
                doc_id_by_key[doc["doc_key"]] = doc_id

            for item, embedding in zip(chunk_entries, doc_embeddings, strict=True):
                chunk_id = uuid.uuid4()
                chunk_id_to_key[chunk_id] = item["chunk_key"]
                db.add(
                    DocumentChunk(
                        id=chunk_id,
                        document_id=doc_id_by_key[item["doc_key"]],
                        organization_id=eval_org_id,
                        chunk_index=item["chunk_idx"],
                        content=item["content"],
                        token_count=len(item["content"].split()),
                        char_count=len(item["content"]),
                        page_number=item["page_number"],
                        page_end=item["page_end"],
                        embedding_provider=embedding_provider.provider_name,
                        embedding_model=embedding_provider.model_name,
                        embedding_dimension=embedding_provider.dimension,
                        embedding=embedding,
                    )
                )
            await db.commit()

            retrieval_service = RetrievalService(db, settings=settings)

            per_method: dict[str, list[dict[str, float]]] = {
                "vector": [],
                "fts": [],
                "hybrid": [],
            }
            per_category: dict[str, dict[str, list[dict[str, float]]]] = defaultdict(
                lambda: {"vector": [], "fts": [], "hybrid": []}
            )
            misses: list[dict[str, Any]] = []

            for q, q_emb in zip(questions, query_embeddings, strict=True):
                expected = set(q["relevant_chunks"])
                category = q["category"]

                vec_res = await retrieval_service.retrieve_vector_only(
                    org_id=eval_org_id,
                    query_embedding=q_emb,
                    top_k=5,
                    min_similarity=0.0,
                )
                fts_res = await retrieval_service.retrieve_fts_only(
                    org_id=eval_org_id,
                    query_text=q["question"],
                    top_k=5,
                )
                hyb_res = await retrieval_service.retrieve_hybrid(
                    org_id=eval_org_id,
                    query_text=q["question"],
                    query_embedding=q_emb,
                    top_k=5,
                    min_similarity=0.0,
                )

                for method_name, res_list in (
                    ("vector", vec_res),
                    ("fts", fts_res),
                    ("hybrid", hyb_res),
                ):
                    ranked_keys = [chunk_id_to_key[c.chunk_id] for c in res_list]
                    m = _compute_metrics(ranked_keys, expected)
                    per_method[method_name].append(m)
                    per_category[category][method_name].append(m)
                    if m["recall@1"] < 1.0:
                        misses.append(
                            {
                                "question_id": q["id"],
                                "category": category,
                                "method": method_name,
                                "expected": sorted(expected),
                                "top_3": ranked_keys[:3],
                            }
                        )

            summary = {
                "dataset_name": dataset["dataset_name"],
                "evaluated_at": datetime.now(timezone.utc).isoformat(),
                "embedding_provider": embedding_provider.provider_name,
                "embedding_model": embedding_provider.model_name,
                "embedding_dimension": embedding_provider.dimension,
                "rrf_k": settings.RAG_RRF_K,
                "document_count": len(dataset["documents"]),
                "chunk_count": len(chunk_entries),
                "question_count": len(questions),
                "overall": {
                    method: _aggregate_method_metrics(rows)
                    for method, rows in per_method.items()
                },
                "by_category": {
                    cat: {
                        method: _aggregate_method_metrics(rows)
                        for method, rows in cat_methods.items()
                    }
                    for cat, cat_methods in sorted(per_category.items())
                },
                "top1_misses_count": {
                    method: sum(1 for m in misses if m["method"] == method)
                    for method in ("vector", "fts", "hybrid")
                },
                "sample_misses": misses[:15],
            }

            RESULTS_PATH.write_text(
                json.dumps(summary, indent=2) + "\n", encoding="utf-8"
            )
            return summary
        finally:
            await db.rollback()
            await db.execute(
                delete(DocumentChunk).where(DocumentChunk.organization_id == eval_org_id)
            )
            await db.execute(
                delete(Document).where(Document.organization_id == eval_org_id)
            )
            await db.execute(
                delete(Project).where(Project.organization_id == eval_org_id)
            )
            await db.execute(
                delete(Membership).where(Membership.organization_id == eval_org_id)
            )
            await db.execute(
                delete(Organization).where(Organization.id == eval_org_id)
            )
            await db.execute(delete(User).where(User.id == eval_user_id))
            await db.commit()


def main() -> None:
    summary = asyncio.run(run_evaluation())
    print("\n=== DevDesk Retrieval Evaluation Summary ===")
    print(
        f"Questions: {summary['question_count']} | "
        f"Chunks: {summary['chunk_count']} | "
        f"Model: {summary['embedding_model']} ({summary['embedding_dimension']}d)"
    )
    print("\nOverall Metrics:")
    print(f"{'Method':<10} {'Recall@1':>10} {'Recall@3':>10} {'Recall@5':>10} {'MRR@5':>10}")
    for method in ("vector", "fts", "hybrid"):
        m = summary["overall"][method]
        print(
            f"{method:<10} {m['recall@1']:>10.4f} {m['recall@3']:>10.4f} "
            f"{m['recall@5']:>10.4f} {m['mrr@5']:>10.4f}"
        )

    print("\nBy Query Category:")
    for cat, methods in summary["by_category"].items():
        print(f"  [{cat}]")
        for method in ("vector", "fts", "hybrid"):
            m = methods[method]
            print(
                f"    {method:<8} R@1={m['recall@1']:.4f}  R@3={m['recall@3']:.4f}  "
                f"R@5={m['recall@5']:.4f}  MRR@5={m['mrr@5']:.4f}"
            )
    print(f"\nSaved detailed results to {RESULTS_PATH}")


if __name__ == "__main__":
    main()
