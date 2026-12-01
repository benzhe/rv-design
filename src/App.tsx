import React, { useEffect } from 'react';
import { TopBar } from './components/ui/TopBar';
import { LeftSidebar } from './components/ui/LeftSidebar';
import { RightInspector } from './components/ui/RightInspector';
import { ViewportOverlays } from './components/ui/ViewportOverlays';
import { Viewport3D } from './components/viewport/Viewport3D';
import { useDesignStore } from './store/useDesignStore';

export const App: React.FC = () => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const store = useDesignStore.getState();

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (store.mode === 'design') {
          if (e.shiftKey) store.redo();
          else store.undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (store.mode === 'design') store.redo();
        return;
      }

      if (e.key === 'Escape') {
        if (store.activeTool === 'add-profile' && store.profileDrawStartMm) {
          store.setProfileDrawStartMm(null);
        } else {
          store.setActiveTool('select');
        }
        return;
      }

      if (store.mode === 'design') {
        if (e.key.toLowerCase() === 'w') {
          store.setGizmoMode('translate');
        } else if (e.key.toLowerCase() === 'e') {
          store.setGizmoMode('rotate');
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          if (store.selectedPartId) {
            store.deletePart(store.selectedPartId);
          } else if (store.selectedHingeId) {
            store.deleteHinge(store.selectedHingeId);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="w-screen h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar />
        <main className="relative flex-1 min-w-0 h-full overflow-hidden">
          <Viewport3D />
          <ViewportOverlays />
        </main>
        <RightInspector />
      </div>
    </div>
  );
};

export default App;
