from __future__ import annotations

from fastapi import APIRouter, Response, status

from app.errors import COMMON_ERROR_RESPONSES
from app.repositories.base import like_pattern
from app.routers.deps import DbDep, IdFilter, PageDep, RecordId, SearchQuery
from app.schemas.common import Page
from app.schemas.employees import Employee, EmployeeCreate, EmployeeDetail, EmployeeStatus, EmployeeUpdate
from app.services.employees import EmployeeService

router = APIRouter(prefix="/employees", tags=["employees"], responses=COMMON_ERROR_RESPONSES)


@router.get("", response_model=Page[Employee], summary="List employees")
def list_employees(
    db: DbDep,
    page: PageDep,
    pod_id: IdFilter = None,
    status: EmployeeStatus | None = None,
    q: SearchQuery = None,
) -> Page[Employee]:
    """Employees ordered by code. Filter by pod, status, or search name / code / email."""
    filters = {"pod_id": pod_id, "status": status, "q": like_pattern(q)}
    return EmployeeService(db).list(filters, limit=page.limit, offset=page.offset)


@router.post("", response_model=Employee, status_code=status.HTTP_201_CREATED, summary="Create an employee")
def create_employee(db: DbDep, body: EmployeeCreate) -> Employee:
    return EmployeeService(db).create(body)


@router.get("/{employee_id}", response_model=EmployeeDetail, summary="Get one employee")
def get_employee(db: DbDep, employee_id: RecordId) -> EmployeeDetail:
    """The employee with their brand-process assignments and weekly-off rules."""
    return EmployeeService(db).get_detail(employee_id)


@router.patch("/{employee_id}", response_model=Employee, summary="Update an employee")
def update_employee(db: DbDep, employee_id: RecordId, body: EmployeeUpdate) -> Employee:
    """Change only the fields sent. Prefer status INACTIVE over deleting people who left."""
    return EmployeeService(db).update(employee_id, body)


@router.delete("/{employee_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete an employee")
def delete_employee(db: DbDep, employee_id: RecordId) -> Response:
    """Also deletes their assignments, weekly-off rules, leaves and comp-offs.
    Refused (409) for pod leads and for employees who appear in saved rosters."""
    EmployeeService(db).delete(employee_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
