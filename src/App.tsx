import React from 'react';
import { DashboardView } from './components/DashboardView';
import { DataGate } from './components/DataState';
import {
  AssignmentsView,
  BrandsView,
  EmployeesView,
  PodsView,
  ProcessesView,
} from './components/EntityViews';
import { Layout } from './components/Layout';
import { MonthlyRosterView } from './components/MonthlyRosterView';
import {
  ConflictCenterView,
  CoverageRulesView,
  HolidaysView,
  LeaveManagementView,
  ReportsView,
  SettingsView,
} from './components/OperationsViews';
import { AuthGate } from './components/LoginView';
import { AuthProvider } from './context/AuthContext';
import { OpsProvider, useOps } from './context/OpsContext';

const ActiveView: React.FC = () => {
  const { activeRoute } = useOps();

  switch (activeRoute) {
    case 'dashboard':
      return <DashboardView />;
    case 'monthly-roster':
      return <MonthlyRosterView />;
    case 'employees':
      return <EmployeesView />;
    case 'brands':
      return <BrandsView />;
    case 'processes':
      return <ProcessesView />;
    case 'pods':
      return <PodsView />;
    case 'assignments':
      return <AssignmentsView />;
    case 'leave-management':
      return <LeaveManagementView />;
    case 'holidays':
      return <HolidaysView />;
    case 'coverage-rules':
      return <CoverageRulesView />;
    case 'conflict-center':
      return <ConflictCenterView />;
    case 'reports':
      return <ReportsView />;
    case 'settings':
      return <SettingsView />;
    default:
      return <DashboardView />;
  }
};

export default function App() {
  return (
    <AuthProvider>
      <AuthGate>
        <OpsProvider>
          <Layout>
            <DataGate>
              <ActiveView />
            </DataGate>
          </Layout>
        </OpsProvider>
      </AuthGate>
    </AuthProvider>
  );
}
