/**
 * 列拖拽指示器 Hook
 * 
 * 在列拖拽过程中显示蓝色参考线，指示目标放置位置
 */

import { useEffect, useRef } from 'react';

/**
 * 创建列拖拽的蓝色参考线指示器
 * 
 * @param containerRef - 表格容器的 ref
 */
export function useColumnDragIndicator(containerRef: React.RefObject<HTMLDivElement | null>) {
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const dragSourceKeyRef = useRef<string | null>(null);
  
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    
    // 创建蓝色参考线元素
    const createIndicator = () => {
      const indicator = document.createElement('div');
      indicator.className = 'column-drag-indicator';
      indicator.style.cssText = `
        position: fixed;
        width: 3px;
        background-color: #3b82f6;
        z-index: 10000;
        pointer-events: none;
        display: none;
        box-shadow: 0 0 6px rgba(59, 130, 246, 0.8);
      `;
      document.body.appendChild(indicator);
      return indicator;
    };
    
    indicatorRef.current = createIndicator();
    
    // 获取 DataGrid 元素
    const getDataGrid = () => container.querySelector('.rdg');
    
    // 获取表头行
    const getHeaderRow = () => container.querySelector('.rdg-header-row');
    
    // 获取拖拽目标列的位置（在两列之间显示线条）
    const getDropPosition = (e: DragEvent) => {
      const headerRow = getHeaderRow();
      const dataGrid = getDataGrid();
      if (!headerRow || !dataGrid) return null;
      
      // 获取所有可拖拽的列头单元格
      const headerCells = Array.from(headerRow.querySelectorAll('.rdg-cell')) as HTMLElement[];
      const mouseX = e.clientX;
      
      // 找到鼠标所在的列间隙
      for (let i = 0; i < headerCells.length; i++) {
        const cell = headerCells[i];
        const rect = cell.getBoundingClientRect();
        
        // 如果鼠标在这个单元格的左半边，在其左侧显示线条
        if (mouseX <= rect.left + rect.width / 2) {
          return { 
            x: rect.left, 
            top: rect.top,
            height: dataGrid.getBoundingClientRect().height
          };
        }
      }
      
      // 如果在最后一列的右半边或之后
      const lastCell = headerCells[headerCells.length - 1];
      if (lastCell) {
        const rect = lastCell.getBoundingClientRect();
        const dataGridRect = dataGrid.getBoundingClientRect();
        return { 
          x: rect.right, 
          top: rect.top,
          height: dataGridRect.height
        };
      }
      
      return null;
    };
    
    // 处理拖拽开始
    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement;
      const cell = target.closest('.rdg-header-row .rdg-cell');
      if (cell && cell.getAttribute('draggable') === 'true') {
        isDraggingRef.current = true;
        // 记录拖拽源的 key
        const colIndex = cell.getAttribute('aria-colindex');
        dragSourceKeyRef.current = colIndex;
      }
    };
    
    // 处理拖拽经过
    const handleDragOver = (e: DragEvent) => {
      if (!isDraggingRef.current || !indicatorRef.current) return;
      
      const pos = getDropPosition(e);
      if (pos) {
        const indicator = indicatorRef.current;
        indicator.style.display = 'block';
        indicator.style.left = `${pos.x - 1}px`;
        indicator.style.top = `${pos.top}px`;
        indicator.style.height = `${pos.height}px`;
      } else {
        indicatorRef.current.style.display = 'none';
      }
    };
    
    // 处理拖拽结束
    const handleDragEnd = () => {
      isDraggingRef.current = false;
      dragSourceKeyRef.current = null;
      if (indicatorRef.current) {
        indicatorRef.current.style.display = 'none';
      }
    };
    
    // 添加事件监听
    container.addEventListener('dragstart', handleDragStart);
    document.addEventListener('dragover', handleDragOver);
    document.addEventListener('dragend', handleDragEnd);
    document.addEventListener('drop', handleDragEnd);
    
    return () => {
      // 清理事件监听
      container.removeEventListener('dragstart', handleDragStart);
      document.removeEventListener('dragover', handleDragOver);
      document.removeEventListener('dragend', handleDragEnd);
      document.removeEventListener('drop', handleDragEnd);
      
      // 移除指示器元素
      if (indicatorRef.current && document.body.contains(indicatorRef.current)) {
        document.body.removeChild(indicatorRef.current);
      }
    };
  }, [containerRef]);
}
