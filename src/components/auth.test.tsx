import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildFixture } from '../api/fixtures';
import type { ApiUser } from '../api/types';
import { AuthProvider } from '../context/AuthContext';
import { OpsProvider } from '../context/OpsContext';
import { Layout } from './Layout';
import { AuthGate, LoginView } from './LoginView';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const PLANNER: ApiUser = { id: 3, username: 'priya', display_name: 'Priya Shah', role: 'PLANNER', permissions: ['read', 'edit'] };
const neverAnswers = { auth: { me: () => new Promise<ApiUser>(() => {}), login: async () => PLANNER, logout: async () => {} } };

describe('sign-in and session UI', () => {
  it('hides the app until the session is checked', () => {
    const html = text(renderToString(
      <AuthProvider client={neverAnswers as never}>
        <AuthGate><p>SECRET ROSTER</p></AuthGate>
      </AuthProvider>,
    ));
    expect(html).toContain('Checking your session');
    expect(html).not.toContain('SECRET ROSTER');
  });

  it('shows the app to a signed-in user', () => {
    const html = text(renderToString(
      <AuthProvider client={neverAnswers as never} initialUser={PLANNER}>
        <AuthGate><p>SECRET ROSTER</p></AuthGate>
      </AuthProvider>,
    ));
    expect(html).toContain('SECRET ROSTER');
  });

  it('renders a sign-in form with proper autocomplete fields', () => {
    const html = renderToString(
      <AuthProvider client={neverAnswers as never}><LoginView message="Your session ended. Please sign in again." /></AuthProvider>,
    );
    expect(html).toContain('autoComplete="username"');
    expect(html).toContain('type="password"');
    expect(html).toContain('current-password');
    expect(text(html)).toContain('Your session ended. Please sign in again.');
    expect(text(html)).toContain('ShiftNest');
    expect(text(html)).toContain('Smart Workforce Management');
  });

  it('shows the signed-in user and role, with a sign-out button, in the layout', () => {
    const html = renderToString(
      <AuthProvider client={neverAnswers as never} initialUser={PLANNER}>
        <OpsProvider initialData={{ raw: buildFixture() }}>
          <Layout><p>content</p></Layout>
        </OpsProvider>
      </AuthProvider>,
    );
    expect(text(html)).toContain('Priya Shah');
    expect(text(html)).toContain('Roster Planner');
    expect(html).toContain('aria-label="Sign out"');
    expect(text(html)).toContain('ShiftNest Smart Workforce Management'); // sidebar brand
    expect(text(html)).not.toMatch(/Datastraw|Ops Roster/);
  });
});
