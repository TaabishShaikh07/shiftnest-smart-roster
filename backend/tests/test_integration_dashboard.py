"""Dashboard summary against a real PostgreSQL database.

The expected numbers are the seed metrics printed by
supabase/tests/02_seed_checks.sql, computed by separate SQL, so these tests
check the dashboard queries independently.
"""

import pytest

pytestmark = pytest.mark.integration


def test_summary_matches_seed_metrics(api):
    response = api.get("/api/dashboard/summary", params={"as_of": "2027-01-13"})
    assert response.status_code == 200, response.text
    s = response.json()
    assert s["as_of"] == "2027-01-13"
    assert s["employees"] == {"total": 34, "active": 32, "notice": 2, "inactive": 0}
    assert len(s["pods"]) == 5 and all(p["lead_name"] for p in s["pods"])
    assert s["brands"] == {"total": 25, "active": 25, "single_resource": 20, "multi_resource": 5,
                           "unstaffed": 0, "single_resource_pct": 80.0}
    assert s["processes"]["processes"] == 5
    assert s["processes"]["brand_processes"] == 65
    assert s["processes"]["by_calendar"] == {"all_days": 18, "daily_except_holidays": 21,
                                             "mon_sat_except_holidays": 26}
    assert s["assignments"] == {"primary": 68, "backup": 36, "multi_brand_employees": 5}
    assert s["staffing_setup"]["brand_processes_without_primary"] == 0
    assert (s["leaves"]["pending"], s["leaves"]["approved"]) == (2, 8)
    assert s["leaves"]["rejected"] + s["leaves"]["cancelled"] == 2
    assert s["holidays"]["in_year"] == 6
    assert s["holidays"]["upcoming"][0] == {"holiday_date": "2027-01-26", "name": "Republic Day"}
    assert sum(s["comp_offs"][k] for k in ("earned", "approved", "taken", "expired", "cancelled")) == 4
    assert s["rosters"] == {"draft": 0, "published": 0, "archived": 0}


def test_date_based_counts_follow_as_of(api, sql):
    leave = sql("select start_date from public.leaves where status = 'APPROVED' order by start_date limit 1")[0]
    day = leave["start_date"]
    expected = sql("select count(distinct employee_id) as n from public.leaves "
                   "where status = 'APPROVED' and :d between start_date and end_date", d=day)[0]["n"]
    s = api.get("/api/dashboard/summary", params={"as_of": day.isoformat()}).json()
    assert s["leaves"]["on_leave_today"] == expected >= 1


def test_summary_is_live_not_hardcoded(api, ids):
    before = api.get("/api/dashboard/summary").json()["employees"]["total"]
    api.post("/api/employees", json={"code": "DS-9002", "full_name": "Live Check", "email": "live.check@example.com",
                                     "job_title": "Associate", "pod_id": ids("pods", "ALPHA")})
    after = api.get("/api/dashboard/summary").json()
    assert after["employees"]["total"] == before + 1
    assert after["as_of"]  # defaults to today in BUSINESS_TIMEZONE


def test_database_health_reports_schema_ready(api):
    assert api.get("/api/health/db").json() == {"status": "ok", "database": "reachable", "schema_ready": True}
