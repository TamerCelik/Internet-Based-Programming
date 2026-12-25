import { useState } from 'react';
import { ChildProfile, ParentProfile } from './api/types';
import { ChildKioskPage } from './pages/ChildKioskPage';
import { LandingAndPairingPage } from './pages/LandingAndPairingPage';
import { ParentDashboardPage } from './pages/ParentDashboardPage';

interface ActiveSession {
  mode: 'LANDING' | 'PARENT' | 'CHILD_KIOSK';
  parentToken: string | null;
  parent: ParentProfile | null;
  deviceToken: string | null;
  child: ChildProfile | null;
}

export function App() {
  const [session, setSession] = useState<ActiveSession>({
    mode: 'LANDING',
    parentToken: null,
    parent: null,
    deviceToken: null,
    child: null,
  });

  if (session.mode === 'CHILD_KIOSK' && session.deviceToken && session.child) {
    return (
      <ChildKioskPage
        deviceToken={session.deviceToken}
        child={session.child}
        parentToken={session.parentToken}
        onExitKiosk={() =>
          setSession((prev) => ({
            ...prev,
            mode: prev.parentToken && prev.parent ? 'PARENT' : 'LANDING',
            deviceToken: null,
            child: null,
          }))
        }
      />
    );
  }

  if (session.mode === 'PARENT' && session.parentToken && session.parent) {
    return (
      <ParentDashboardPage
        token={session.parentToken}
        parent={session.parent}
        onLaunchChildKioskPreview={(deviceToken, child) =>
          setSession((prev) => ({
            ...prev,
            mode: 'CHILD_KIOSK',
            deviceToken,
            child,
          }))
        }
        onLogout={() =>
          setSession({
            mode: 'LANDING',
            parentToken: null,
            parent: null,
            deviceToken: null,
            child: null,
          })
        }
      />
    );
  }

  return (
    <LandingAndPairingPage
      onParentAuthenticated={(parentToken, parent) =>
        setSession({
          mode: 'PARENT',
          parentToken,
          parent,
          deviceToken: null,
          child: null,
        })
      }
      onChildPaired={(deviceToken, child) =>
        setSession((prev) => ({
          ...prev,
          mode: 'CHILD_KIOSK',
          deviceToken,
          child,
        }))
      }
    />
  );
}
