import type { Project } from '@/types';

export const mockProject: Project = {
  id: 'project-1',
  name: 'V7demoTest',
  fields: [
    {
      id: 'question',
      name: 'question',
      type: 'text',
      componentType: 'textarea',
      config: {
        tool: 'user-input',
        reasoningEffort: 'Low',
        aiCitations: false,
        prompt: '',
      },
      layout: { x: 0, y: 0, w: 6, h: 4 },
    },
    {
      id: 'imgUrl',
      name: 'imgUrl',
      type: 'url',
      componentType: 'image-viewer',
      config: {},
      layout: { x: 6, y: 0, w: 6, h: 6 },
    },
  ],
  data: [
    {
      id: 'row-1',
      question: '在电脑端使用图讯找视频实现',
      imgUrl: 'https://images.unsplash.com/photo-1752679557481-5eb760fa0e573',
    },
    {
      id: 'row-2',
      question: '示例问题 2',
      imgUrl: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb',
    },
    {
      id: 'row-3',
      question: '示例问题 3',
      imgUrl: 'https://images.unsplash.com/photo-1472214103451-9374bd1c798e',
    },
  ],
  views: [
    {
      id: 'main',
      name: 'Main',
      visibleFields: ['question', 'imgUrl'],
    },
    {
      id: 'check',
      name: 'check',
      visibleFields: ['question', 'imgUrl'],
    },
    {
      id: 'viewA',
      name: 'A',
      visibleFields: ['question'],
    },
  ],
  currentView: 'main',
};
