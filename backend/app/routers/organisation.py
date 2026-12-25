"""Pods, brands, processes and employee assignments."""

from __future__ import annotations

from fastapi import APIRouter, Response, status

from app.errors import COMMON_ERROR_RESPONSES
from app.repositories.base import like_pattern
from app.routers.deps import DbDep, IdFilter, PageDep, RecordId, SearchQuery
from app.schemas.assignments import Assignment, AssignmentCreate, AssignmentRole, AssignmentUpdate
from app.schemas.brands import Brand, BrandCreate, BrandDetail, BrandUpdate
from app.schemas.common import Page
from app.schemas.pods import Pod, PodCreate, PodUpdate
from app.schemas.processes import Priority, Process, ProcessCreate, ProcessUpdate
from app.services.resources import AssignmentService, BrandService, PodService, ProcessService

NO_CONTENT = status.HTTP_204_NO_CONTENT
CREATED = status.HTTP_201_CREATED

# --------------------------------------------------------------------------- #
# Pods
# --------------------------------------------------------------------------- #

pods = APIRouter(prefix="/pods", tags=["pods"], responses=COMMON_ERROR_RESPONSES)


@pods.get("", response_model=Page[Pod], summary="List pods")
def list_pods(db: DbDep, page: PageDep) -> Page[Pod]:
    """Pods with their lead and employee / brand counts."""
    return PodService(db).list({}, limit=page.limit, offset=page.offset)


@pods.post("", response_model=Pod, status_code=CREATED, summary="Create a pod")
def create_pod(db: DbDep, body: PodCreate) -> Pod:
    """Create the pod, move employees into it, then set ``lead_employee_id`` with PATCH."""
    return PodService(db).create(body)


@pods.get("/{pod_id}", response_model=Pod, summary="Get one pod")
def get_pod(db: DbDep, pod_id: RecordId) -> Pod:
    return PodService(db).get(pod_id)


@pods.patch("/{pod_id}", response_model=Pod, summary="Update a pod")
def update_pod(db: DbDep, pod_id: RecordId, body: PodUpdate) -> Pod:
    """``lead_employee_id`` must be an employee of this pod (422 otherwise)."""
    return PodService(db).update(pod_id, body)


@pods.delete("/{pod_id}", status_code=NO_CONTENT, summary="Delete a pod")
def delete_pod(db: DbDep, pod_id: RecordId) -> Response:
    """Refused (409) while the pod still has employees or brands."""
    PodService(db).delete(pod_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Brands
# --------------------------------------------------------------------------- #

brands = APIRouter(prefix="/brands", tags=["brands"], responses=COMMON_ERROR_RESPONSES)


@brands.get("", response_model=Page[Brand], summary="List brands")
def list_brands(
    db: DbDep, page: PageDep, pod_id: IdFilter = None, is_active: bool | None = None, q: SearchQuery = None
) -> Page[Brand]:
    """Brands with their pod, process count and staffing model (single / multi-resource)."""
    filters = {"pod_id": pod_id, "is_active": is_active, "q": like_pattern(q)}
    return BrandService(db).list(filters, limit=page.limit, offset=page.offset)


@brands.post("", response_model=Brand, status_code=CREATED, summary="Create a brand")
def create_brand(db: DbDep, body: BrandCreate) -> Brand:
    return BrandService(db).create(body)


@brands.get("/{brand_id}", response_model=BrandDetail, summary="Get one brand")
def get_brand(db: DbDep, brand_id: RecordId) -> BrandDetail:
    """The brand with the processes it runs: calendar, minimum staff, shift and staffing.
    Their ``id`` values are the ``brand_process_id`` used by assignments."""
    return BrandService(db).get_detail(brand_id)


@brands.patch("/{brand_id}", response_model=Brand, summary="Update a brand")
def update_brand(db: DbDep, brand_id: RecordId, body: BrandUpdate) -> Brand:
    return BrandService(db).update(brand_id, body)


@brands.delete("/{brand_id}", status_code=NO_CONTENT, summary="Delete a brand")
def delete_brand(db: DbDep, brand_id: RecordId) -> Response:
    """Also deletes its brand processes and their assignments.
    Refused (409) once the brand appears in a saved roster: set is_active false instead."""
    BrandService(db).delete(brand_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Processes
# --------------------------------------------------------------------------- #

processes = APIRouter(prefix="/processes", tags=["processes"], responses=COMMON_ERROR_RESPONSES)


@processes.get("", response_model=Page[Process], summary="List processes")
def list_processes(db: DbDep, page: PageDep, priority: Priority | None = None) -> Page[Process]:
    return ProcessService(db).list({"priority": priority}, limit=page.limit, offset=page.offset)


@processes.post("", response_model=Process, status_code=CREATED, summary="Create a process")
def create_process(db: DbDep, body: ProcessCreate) -> Process:
    return ProcessService(db).create(body)


@processes.get("/{process_id}", response_model=Process, summary="Get one process")
def get_process(db: DbDep, process_id: RecordId) -> Process:
    return ProcessService(db).get(process_id)


@processes.patch("/{process_id}", response_model=Process, summary="Update a process")
def update_process(db: DbDep, process_id: RecordId, body: ProcessUpdate) -> Process:
    return ProcessService(db).update(process_id, body)


@processes.delete("/{process_id}", status_code=NO_CONTENT, summary="Delete a process")
def delete_process(db: DbDep, process_id: RecordId) -> Response:
    """Refused (409) while any brand runs this process."""
    ProcessService(db).delete(process_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Employee assignments
# --------------------------------------------------------------------------- #

assignments = APIRouter(prefix="/assignments", tags=["assignments"], responses=COMMON_ERROR_RESPONSES)


@assignments.get("", response_model=Page[Assignment], summary="List employee assignments")
def list_assignments(
    db: DbDep,
    page: PageDep,
    employee_id: IdFilter = None,
    brand_id: IdFilter = None,
    process_id: IdFilter = None,
    brand_process_id: IdFilter = None,
    assignment_role: AssignmentRole | None = None,
) -> Page[Assignment]:
    """Who works on which brand process, as PRIMARY or BACKUP."""
    filters = {
        "employee_id": employee_id, "brand_id": brand_id, "process_id": process_id,
        "brand_process_id": brand_process_id, "assignment_role": assignment_role,
    }
    return AssignmentService(db).list(filters, limit=page.limit, offset=page.offset)


@assignments.post("", response_model=Assignment, status_code=CREATED, summary="Assign an employee")
def create_assignment(db: DbDep, body: AssignmentCreate) -> Assignment:
    return AssignmentService(db).create(body)


@assignments.get("/{assignment_id}", response_model=Assignment, summary="Get one assignment")
def get_assignment(db: DbDep, assignment_id: RecordId) -> Assignment:
    return AssignmentService(db).get(assignment_id)


@assignments.patch("/{assignment_id}", response_model=Assignment, summary="Change an assignment's role")
def update_assignment(db: DbDep, assignment_id: RecordId, body: AssignmentUpdate) -> Assignment:
    return AssignmentService(db).update(assignment_id, body)


@assignments.delete("/{assignment_id}", status_code=NO_CONTENT, summary="Remove an assignment")
def delete_assignment(db: DbDep, assignment_id: RecordId) -> Response:
    AssignmentService(db).delete(assignment_id)
    return Response(status_code=NO_CONTENT)


# --------------------------------------------------------------------------- #
# Brand processes (operating calendar, minimum staff) and coverage requirements
# --------------------------------------------------------------------------- #

from app.schemas.brand_processes import (  # noqa: E402
    BrandProcess as BrandProcessRecord,
    BrandProcessCreate,
    BrandProcessUpdate,
    CoverageRequirement,
    CoverageRequirementCreate,
    CoverageRequirementUpdate,
)
from app.schemas.brands import CalendarType  # noqa: E402
from app.services.resources import BrandProcessService, CoverageRequirementService  # noqa: E402

brand_processes = APIRouter(prefix="/brand-processes", tags=["brand processes"], responses=COMMON_ERROR_RESPONSES)


@brand_processes.get("", response_model=Page[BrandProcessRecord], summary="List brand processes")
def list_brand_processes(
    db: DbDep,
    page: PageDep,
    brand_id: IdFilter = None,
    process_id: IdFilter = None,
    calendar_type: CalendarType | None = None,
    is_active: bool | None = None,
) -> Page[BrandProcessRecord]:
    filters = {"brand_id": brand_id, "process_id": process_id, "calendar_type": calendar_type, "is_active": is_active}
    return BrandProcessService(db).list(filters, limit=page.limit, offset=page.offset)


@brand_processes.post("", response_model=BrandProcessRecord, status_code=CREATED, summary="Add a process to a brand")
def create_brand_process(db: DbDep, body: BrandProcessCreate) -> BrandProcessRecord:
    return BrandProcessService(db).create(body)


@brand_processes.get("/{brand_process_id}", response_model=BrandProcessRecord, summary="Get one brand process")
def get_brand_process(db: DbDep, brand_process_id: RecordId) -> BrandProcessRecord:
    return BrandProcessService(db).get(brand_process_id)


@brand_processes.patch("/{brand_process_id}", response_model=BrandProcessRecord, summary="Update a brand process")
def update_brand_process(db: DbDep, brand_process_id: RecordId, body: BrandProcessUpdate) -> BrandProcessRecord:
    return BrandProcessService(db).update(brand_process_id, body)


@brand_processes.delete("/{brand_process_id}", status_code=NO_CONTENT, summary="Remove a process from a brand")
def delete_brand_process(db: DbDep, brand_process_id: RecordId) -> Response:
    BrandProcessService(db).delete(brand_process_id)
    return Response(status_code=NO_CONTENT)


coverage = APIRouter(prefix="/coverage-requirements", tags=["coverage requirements"], responses=COMMON_ERROR_RESPONSES)


@coverage.get("", response_model=Page[CoverageRequirement], summary="List coverage requirements")
def list_coverage(db: DbDep, page: PageDep, brand_process_id: IdFilter = None) -> Page[CoverageRequirement]:
    return CoverageRequirementService(db).list({"brand_process_id": brand_process_id}, limit=page.limit, offset=page.offset)


@coverage.post("", response_model=CoverageRequirement, status_code=CREATED, summary="Add a coverage requirement")
def create_coverage(db: DbDep, body: CoverageRequirementCreate) -> CoverageRequirement:
    return CoverageRequirementService(db).create(body)


@coverage.patch("/{requirement_id}", response_model=CoverageRequirement, summary="Update a coverage requirement")
def update_coverage(db: DbDep, requirement_id: RecordId, body: CoverageRequirementUpdate) -> CoverageRequirement:
    return CoverageRequirementService(db).update(requirement_id, body)


@coverage.delete("/{requirement_id}", status_code=NO_CONTENT, summary="Delete a coverage requirement")
def delete_coverage(db: DbDep, requirement_id: RecordId) -> Response:
    CoverageRequirementService(db).delete(requirement_id)
    return Response(status_code=NO_CONTENT)
