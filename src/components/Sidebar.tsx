'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Plus, Users, MoreHorizontal, Pencil, Trash2, PanelLeftClose, PanelLeft, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAppStore } from '@/lib/store';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface SidebarProps {
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

export function Sidebar({ collapsed = false, onCollapsedChange }: SidebarProps) {
  const router = useRouter();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [projectToRename, setProjectToRename] = useState<{ id: string; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<{ id: string; name: string } | null>(null);
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);
  const { projects, currentProjectId, createProject, switchProject, deleteProject, renameProject, currentUser } = useAppStore();

  // 过滤出当前用户可访问的项目（自己创建的 + 被邀请加入的，admin 可访问所有）
  // 注意：排序已在 store 层统一处理（sortProjectsByTime），这里只做过滤和去重
  const accessibleProjects = useMemo(() => {
    if (!currentUser) return projects; // 未登录时显示所有项目（兼容旧数据）
    
    // Admin 用户可访问所有项目
    const filtered = currentUser.isAdmin 
      ? projects 
      : projects.filter(project => {
          // 项目创建者（owner）
          if (project.owner === currentUser.id) return true;
          // 没有 owner 的旧项目，显示给所有人
          if (!project.owner) return true;
          // 是项目成员
          if (project.members?.some(m => m.userId === currentUser.id)) return true;
          return false;
        });
    
    // 去重：确保每个项目 ID 只出现一次（保持原有顺序）
    const seen = new Set<string>();
    return filtered.filter(project => {
      if (seen.has(project.id)) return false;
      seen.add(project.id);
      return true;
    });
    // 不再需要在这里排序，store 已保证顺序
  }, [projects, currentUser]);

  const handleCreateProject = async () => {
    if (newProjectName.trim()) {
      const projectId = await createProject(newProjectName.trim());
      setNewProjectName('');
      setCreateDialogOpen(false);
      
      // 跳转到新建的项目
      if (projectId) {
        router.push(`/${projectId}`);
      }
    }
  };

  const handleOpenRenameDialog = (project: { id: string; name: string }) => {
    setProjectToRename(project);
    setRenameValue(project.name);
    setOpenPopoverId(null);
    setRenameDialogOpen(true);
  };

  const handleRenameProject = async () => {
    if (projectToRename && renameValue.trim() && renameValue.trim() !== projectToRename.name) {
      await renameProject(projectToRename.id, renameValue.trim());
      setRenameDialogOpen(false);
      setProjectToRename(null);
      setRenameValue('');
    }
  };

  const handleOpenDeleteDialog = (project: { id: string; name: string }) => {
    setProjectToDelete(project);
    setOpenPopoverId(null);
    setDeleteDialogOpen(true);
  };

  const handleDeleteProject = async () => {
    if (projectToDelete) {
      const nextProjectId = await deleteProject(projectToDelete.id);
      setDeleteDialogOpen(false);
      setProjectToDelete(null);
      // 跳转到下一个项目或首页
      if (nextProjectId) {
        router.push(`/${nextProjectId}`);
      } else {
        router.push('/');
      }
    }
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div className={`${collapsed ? 'w-14' : 'w-52'} bg-gray-50 border-r border-gray-200 flex flex-col h-full transition-all duration-200`}>
        {/* Logo - 与 TopBar 高度对齐 */}
        <div className="h-14 px-4 border-b border-gray-200 flex items-center">
          <div className="flex items-center gap-2.5">
            {/* ===== 变体 A: 钻石/晶体造型 - 数据锻造成宝石 ===== */}
            <svg width="26" height="26" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="flex-shrink-0">
              <path d="M16 3L28 12L16 29L4 12L16 3Z" fill="url(#diamond-a)"/>
              <path d="M16 3L28 12H4L16 3Z" fill="#818cf8"/>
              <path d="M16 12L28 12L16 29V12Z" fill="#6366f1" fillOpacity="0.7"/>
              <defs>
                <linearGradient id="diamond-a" x1="16" y1="3" x2="16" y2="29">
                  <stop offset="0%" stopColor="#a78bfa"/>
                  <stop offset="100%" stopColor="#6366f1"/>
                </linearGradient>
              </defs>
            </svg>
            {/* ===== 变体 C: 齿轮/机械感 - 简化版 ===== */}
            {/* <svg width="26" height="26" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="flex-shrink-0">
              <circle cx="16" cy="16" r="12" fill="#6366f1"/>
              <circle cx="16" cy="16" r="5" fill="#fff"/>
              <rect x="14" y="2" width="4" height="6" rx="1" fill="#6366f1"/>
              <rect x="14" y="24" width="4" height="6" rx="1" fill="#6366f1"/>
              <rect x="2" y="14" width="6" height="4" rx="1" fill="#6366f1"/>
              <rect x="24" y="14" width="6" height="4" rx="1" fill="#6366f1"/>
            </svg> */}

            {/* ===== 变体 D: 数据流/连接 - 三点连线 ===== */}
            {/* <svg width="26" height="26" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="flex-shrink-0">
              <circle cx="8" cy="8" r="5" fill="#a78bfa"/>
              <circle cx="24" cy="8" r="5" fill="#818cf8"/>
              <circle cx="16" cy="24" r="6" fill="#6366f1"/>
              <path d="M11 11L14 20M21 11L18 20" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round"/>
            </svg> */}

            {/* ===== 变体 F: 抽象 Q + 数据点 ===== */}
            {/* <svg width="26" height="26" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="flex-shrink-0">
              <path d="M16 4C9.4 4 4 9.4 4 16s5.4 12 12 12c3.2 0 6.1-1.3 8.2-3.3l3.5 3.5c.8.8 2 .8 2.8 0s.8-2 0-2.8l-3.5-3.5c2-2.1 3.3-5 3.3-8.2C28 9.4 22.6 4 16 4zm0 18c-3.3 0-6-2.7-6-6s2.7-6 6-6 6 2.7 6 6-2.7 6-6 6z" fill="#6366f1"/>
              <circle cx="16" cy="16" r="3" fill="#818cf8"/>
            </svg> */}

            {!collapsed && <span className="font-semibold text-slate-800">DataCanvas</span>}
          </div>
        </div>

        {/* Search - 展开时显示 */}
        {!collapsed && (
          <div className="px-3 py-2">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-gray-400" />
              <Input
                placeholder="搜索"
                className="pl-8 h-9 text-sm"
              />
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1 h-7 w-7 p-0"
                onClick={() => setCreateDialogOpen(true)}
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </div>
        )}

        {/* 收起时的快捷按钮 */}
        {collapsed && (
          <div className="px-2 py-2 space-y-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full h-9 p-0"
                  onClick={() => setCreateDialogOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">新建项目</TooltipContent>
            </Tooltip>
          </div>
        )}

        {/* Project List */}
        <div className="flex-1 px-2 py-2 overflow-y-auto">
          <div className="space-y-1">
            {accessibleProjects.length === 0 ? (
              <div className="text-xs text-gray-500 text-center py-4">
                {collapsed ? '' : '暂无项目'}
              </div>
            ) : (
              accessibleProjects.map(project => {
                // 收起状态下的项目图标
                if (collapsed) {
                  return (
                    <Tooltip key={project.id}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className={`w-full h-9 flex items-center justify-center rounded-md ${
                            currentProjectId === project.id
                              ? 'bg-gray-200'
                              : 'hover:bg-gray-100'
                          }`}
                          onClick={() => {
                            router.push(`/${project.id}`);
                          }}
                        >
                          <FileText className="w-4 h-4 text-gray-400" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right">
                        {project.name}
                      </TooltipContent>
                    </Tooltip>
                  );
                }
                
                // 展开状态下的完整项目项
                const isOwner = !project.owner || project.owner === currentUser?.id;
                
                return (
                  <div
                    key={project.id}
                    className={`group flex items-center w-full rounded-md text-sm font-normal ${
                      currentProjectId === project.id
                        ? 'bg-gray-200'
                        : 'hover:bg-gray-100'
                    }`}
                  >
                    <button
                      type="button"
                      className="flex-1 flex items-center px-3 py-2 text-left min-w-0"
                      onClick={() => {
                        router.push(`/${project.id}`);
                      }}
                    >
                      <FileText className="w-4 h-4 text-gray-400 mr-2 flex-shrink-0" />
                      <span className="truncate flex-1">{project.name}</span>
                    </button>
                    
                    {/* More Options Popover */}
                    <Popover open={openPopoverId === project.id} onOpenChange={(open) => setOpenPopoverId(open ? project.id : null)}>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className="p-1.5 mr-1 rounded opacity-0 group-hover:opacity-100 hover:bg-gray-300 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <MoreHorizontal className="w-4 h-4 text-gray-500" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-48 p-1" align="start" side="bottom">
                        <div className="flex flex-col">
                          {/* Project Info */}
                          <div className="px-3 py-2 border-b border-gray-100">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 bg-red-400 rounded-full flex items-center justify-center">
                                <span className="text-white text-xs font-medium">
                                  {project.name.charAt(0).toUpperCase()}
                                </span>
                              </div>
                              <div>
                                <div className="text-sm font-medium truncate max-w-[120px]">{project.name}</div>
                                <div className="text-xs text-gray-400">暂无描述</div>
                              </div>
                            </div>
                          </div>
                          
                          {/* Actions */}
                          <button
                            type="button"
                            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-sm"
                            onClick={() => handleOpenRenameDialog(project)}
                          >
                            <Pencil className="w-4 h-4" />
                            <span>重命名</span>
                          </button>
                          
                          {isOwner && (
                            <button
                              type="button"
                              className="flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-sm"
                              onClick={() => handleOpenDeleteDialog(project)}
                            >
                              <Trash2 className="w-4 h-4" />
                              <span>删除</span>
                            </button>
                          )}
                        </div>
                      </PopoverContent>
                    </Popover>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 底部：展开/收起按钮 */}
        <div className="h-12 px-2 border-t border-gray-200 flex items-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className={`${collapsed ? 'w-full' : 'w-full justify-start'} h-8`}
                onClick={() => onCollapsedChange?.(!collapsed)}
              >
                {collapsed ? (
                  <PanelLeft className="h-4 w-4" />
                ) : (
                  <>
                    <PanelLeftClose className="h-4 w-4 mr-2" />
                    <span className="text-sm text-gray-500">收起侧边栏</span>
                  </>
                )}
              </Button>
            </TooltipTrigger>
            {collapsed && (
              <TooltipContent side="right">展开侧边栏</TooltipContent>
            )}
          </Tooltip>
        </div>

      {/* Create Project Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>新建项目</DialogTitle>
            <DialogDescription>
              请输入新项目名称
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="项目名称..."
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleCreateProject();
                }
              }}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleCreateProject} disabled={!newProjectName.trim()}>
              创建
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Project Dialog */}
      <Dialog open={renameDialogOpen} onOpenChange={setRenameDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>重命名项目</DialogTitle>
            <DialogDescription>
              请输入「{projectToRename?.name}」的新名称
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="新项目名称..."
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleRenameProject();
                }
              }}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameDialogOpen(false)}>
              取消
            </Button>
            <Button 
              onClick={handleRenameProject} 
              disabled={!renameValue.trim() || renameValue.trim() === projectToRename?.name}
            >
              重命名
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Project Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>删除项目</DialogTitle>
            <DialogDescription>
              确定要删除「{projectToDelete?.name}」吗？此操作无法撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button variant="destructive" onClick={handleDeleteProject}>
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  );
}
