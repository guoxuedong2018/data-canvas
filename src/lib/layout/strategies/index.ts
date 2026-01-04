/**
 * 布局策略注册表
 * 
 * 所有布局策略在此注册，新增布局模式只需：
 * 1. 在 strategies/ 目录创建策略文件
 * 2. 在此文件注册策略
 * 3. 在 types/layout.ts 的 LayoutMode 中添加类型
 */

import type { LayoutMode } from '@/types/layout';
import type { LayoutStrategy, StrategyRegistry } from '../types';
import { ThreeColumnStrategy } from './three-column';
import { ThreeColumnVerticalStrategy } from './three-column-vertical';

// ============================================================================
// 策略实例
// ============================================================================

const threeColumnStrategy = new ThreeColumnStrategy();
const threeColumnVerticalStrategy = new ThreeColumnVerticalStrategy();

// ============================================================================
// 策略注册表
// ============================================================================

const strategyRegistry = new Map<LayoutMode, LayoutStrategy>([
  ['three-column', threeColumnStrategy],
  ['three-column-vertical', threeColumnVerticalStrategy],
]);

/**
 * 获取布局策略
 * @param layoutMode 布局模式
 * @returns 对应的布局策略，如果未找到则返回默认策略
 */
export function getLayoutStrategy(layoutMode: LayoutMode): LayoutStrategy {
  return strategyRegistry.get(layoutMode) || threeColumnStrategy;
}

/**
 * 获取所有已注册的策略
 */
export function getAllStrategies(): LayoutStrategy[] {
  return Array.from(strategyRegistry.values());
}

/**
 * 检查策略是否已注册
 */
export function hasStrategy(layoutMode: LayoutMode): boolean {
  return strategyRegistry.has(layoutMode);
}

// 导出策略类供外部使用
export { ThreeColumnStrategy, ThreeColumnVerticalStrategy };
