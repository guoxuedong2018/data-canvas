// 千机编辑器主题 hook（持久化用户偏好到 localStorage）
// 设计：仅 DraggableCodeEditor 全屏入口接入；inline / workflow 内嵌在亮色面板中，强制 light
'use client';

import { useCallback, useEffect, useState } from 'react';
import type { QianjiTheme } from './qianjiEditorThemeDark';

const STORAGE_KEY = 'qianji.editor.theme';

export function useQianjiEditorTheme(): [QianjiTheme, (t: QianjiTheme) => void] {
  const [theme, setThemeState] = useState<QianjiTheme>('light');

  useEffect(() => {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      if (v === 'dark' || v === 'light') setThemeState(v);
    } catch {
      /* ignore */
    }
  }, []);

  const setTheme = useCallback((t: QianjiTheme) => {
    setThemeState(t);
    try {
      localStorage.setItem(STORAGE_KEY, t);
    } catch {
      /* ignore */
    }
  }, []);

  return [theme, setTheme];
}
