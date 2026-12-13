import React, { useEffect, useState } from 'react';
import { TopBar } from './components/ui/TopBar';
import { LeftSidebar } from './components/ui/LeftSidebar';
import { RightInspector } from './components/ui/RightInspector';
import { ViewportOverlays } from './components/ui/ViewportOverlays';
import { Viewport3D } from './components/viewport/Viewport3D';
import { AiLayoutAssistant } from './components/ui/AiLayoutAssistant';
import { ApiKeyModal } from './components/ui/ApiKeyModal';
import { hasStoredApiKey } from './services/qwenSettings';
import { useDesignStore } from './store/useDesignStore';

export const App: React.FC = () => {
  const [aiOpen, setAiOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [apiKeyModalReason, setApiKeyModalReason] = useState('');
  const [openAiAfterKeySaved, setOpenAiAfterKeySaved] = useState(false);
  const [settingsVersion, setSettingsVersion] = useState(0);

  const handleToggleAi = () => {
    if (aiOpen) {
      setAiOpen(false);
      return;
    }

    if (!hasStoredApiKey()) {
      useDesignStore
        .getState()
        .showToast('未检测到千问 API Key，请先添加后再启动语音/文字布局助手', 'warn');
      setApiKeyModalReason(
        '启动文字/语音布局功能前，请先在 localStorage 中配置阿里云百炼（千问）API Key。'
      );
      setOpenAiAfterKeySaved(true);
      setApiKeyModalOpen(true);
      return;
    }

    setAiOpen(true);
  };

  const handleRequireApiKey = (reason: string) => {
    setApiKeyModalReason(reason);
    setOpenAiAfterKeySaved(!aiOpen);
    setApiKeyModalOpen(true);
  };

  const handleApiKeySaved = () => {
    setApiKeyModalOpen(false);
    setSettingsVersion((v) => v + 1);
    useDesignStore.getState().showToast('已保存千问 API Key 与模型配置', 'success');
    if (openAiAfterKeySaved) {
      setOpenAiAfterKeySaved(false);
      setAiOpen(true);
    }
  };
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
        if (store.mode === 'design' || store.mode === 'annotate') {
          if (e.shiftKey) store.redo();
          else store.undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (store.mode === 'design' || store.mode === 'annotate') store.redo();
        return;
      }

      if (e.key === 'Escape') {
        if (store.mode === 'annotate') {
          if (store.annotateTool !== 'select') {
            store.setAnnotateTool('select');
          } else {
            store.selectAnnotation(null);
          }
        } else if (store.activeTool === 'add-profile' && store.profileDrawStartMm) {
          store.setProfileDrawStartMm(null);
        } else {
          store.setActiveTool('select');
        }
        return;
      }

      if (store.mode === 'annotate') {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (store.selectedAnnotationId) {
            store.deleteAnnotation(store.selectedAnnotationId);
          }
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
          } else if (store.selectedProfilePivotId) {
            store.deleteProfilePivot(store.selectedProfilePivotId);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="w-screen h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar aiOpen={aiOpen} onToggleAi={handleToggleAi} />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar />
        <main className="relative flex-1 min-w-0 h-full overflow-hidden">
          <Viewport3D />
          <ViewportOverlays />
          <AiLayoutAssistant
            open={aiOpen}
            settingsVersion={settingsVersion}
            onClose={() => setAiOpen(false)}
            onRequireApiKey={handleRequireApiKey}
          />
        </main>
        <RightInspector />
      </div>
      <ApiKeyModal
        open={apiKeyModalOpen}
        reason={apiKeyModalReason}
        onClose={() => {
          setApiKeyModalOpen(false);
          setOpenAiAfterKeySaved(false);
        }}
        onSaved={handleApiKeySaved}
      />
    </div>
  );
};

export default App;
