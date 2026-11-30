'use client';

import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { BRAND_DOCS_URL } from '@/lib/brand';
import { useAppStore } from '@/lib/store';
import { flushUnsavedDrafts } from '@/lib/unsavedDrafts';
import {
  BookOpen,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  MoreHorizontal,
  PanelLeft,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

interface SidebarProps {
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

export function Sidebar({ collapsed = false, onCollapsedChange }: SidebarProps) {
  const router = useRouter();
  const navigate = (href: string) => {
    flushUnsavedDrafts();
    router.push(href);
  };
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [projectToRename, setProjectToRename] = useState<{ id: string; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<{ id: string; name: string } | null>(null);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [projectToDuplicate, setProjectToDuplicate] = useState<{ id: string; name: string } | null>(null);
  const [duplicateName, setDuplicateName] = useState('');
  const [duplicateIncludeData, setDuplicateIncludeData] = useState(true);
  const [duplicating, setDuplicating] = useState(false);
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);
  const [hasViewedDocs, setHasViewedDocs] = useState(true); // 默认 true 避免闪烁
  const { projects, currentProjectId, createProject, duplicateProject, deleteProject, renameProject, currentUser } =
    useAppStore();

  const DOC_URL = process.env.NEXT_PUBLIC_DOCS_URL || BRAND_DOCS_URL;

  useEffect(() => {
    const viewed = localStorage.getItem('data_canvas_docs_viewed');
    setHasViewedDocs(viewed === 'true');
  }, []);

  const handleOpenDocs = () => {
    window.open(DOC_URL, '_blank', 'noopener,noreferrer');
    localStorage.setItem('data_canvas_docs_viewed', 'true');
    setHasViewedDocs(true);
  };

  // 过滤出当前用户可访问的项目（自己创建的 + 被邀请加入的，admin 可访问所有）
  // 注意：排序已在 store 层统一处理（sortProjectsByTime），这里只做过滤和去重
  const accessibleProjects = useMemo(() => {
    if (!currentUser) return projects; // 未登录时显示所有项目（兼容旧数据）

    // Admin 用户可访问所有项目
    const filtered = currentUser.isAdmin
      ? projects
      : projects.filter((project) => {
          // 项目创建者（owner）
          if (project.owner === currentUser.id) return true;
          // 没有 owner 的旧项目，显示给所有人
          if (!project.owner) return true;
          // 是项目成员
          if (project.members?.some((m) => m.userId === currentUser.id)) return true;
          return false;
        });

    // 去重：确保每个项目 ID 只出现一次（保持原有顺序）
    const seen = new Set<string>();
    return filtered.filter((project) => {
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
        navigate(`/${projectId}`);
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

  const handleOpenDuplicateDialog = (project: { id: string; name: string }) => {
    setProjectToDuplicate(project);
    setDuplicateName(`${project.name} 副本`);
    setDuplicateIncludeData(true);
    setOpenPopoverId(null);
    setDuplicateDialogOpen(true);
  };

  const handleDuplicateProject = async () => {
    if (!projectToDuplicate || !duplicateName.trim() || duplicating) return;
    setDuplicating(true);
    try {
      const newProjectId = await duplicateProject(projectToDuplicate.id, duplicateName.trim(), duplicateIncludeData);
      setDuplicateDialogOpen(false);
      setProjectToDuplicate(null);
      if (newProjectId) {
        navigate(`/${newProjectId}`);
      }
    } finally {
      setDuplicating(false);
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
        navigate(`/${nextProjectId}`);
      } else {
        navigate('/');
      }
    }
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div
        className={`${collapsed ? 'w-14' : 'w-52'} bg-gray-50 border-r border-gray-200 flex flex-col h-full transition-[width] duration-200`}
      >
        {/* Logo - 与 TopBar 高度对齐 */}
        <div className="h-14 px-4 border-b border-gray-200 flex items-center">
          <div className="flex items-center gap-2.5">
            <BrandLogo />
            {!collapsed && <span className="font-semibold tracking-tight text-slate-900">DataCanvas</span>}
          </div>
        </div>

        {/* Search - 展开时显示 */}
        {!collapsed && (
          <div className="px-3 py-2">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-gray-400" />
              <Input placeholder="搜索" className="pl-8 h-9 text-sm" />
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1 h-7 w-7 p-0"
                aria-label="新建项目"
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
                  aria-label="新建项目"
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
              <div className="text-xs text-gray-500 text-center py-4">{collapsed ? '' : '暂无项目'}</div>
            ) : (
              accessibleProjects.map((project) => {
                // 收起状态下的项目图标
                if (collapsed) {
                  return (
                    <Tooltip key={project.id}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={project.name}
                          className={`w-full h-9 flex items-center justify-center rounded-md ${
                            currentProjectId === project.id ? 'bg-gray-200' : 'hover:bg-gray-100'
                          }`}
                          onClick={() => {
                            navigate(`/${project.id}`);
                          }}
                        >
                          <FileText className="w-4 h-4 text-gray-400" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right">{project.name}</TooltipContent>
                    </Tooltip>
                  );
                }

                // 展开状态下的完整项目项
                const isOwner = !project.owner || project.owner === currentUser?.id;

                return (
                  <div
                    key={project.id}
                    className={`group flex items-center w-full rounded-md text-sm font-normal ${
                      currentProjectId === project.id ? 'bg-gray-200' : 'hover:bg-gray-100'
                    }`}
                  >
                    <button
                      type="button"
                      className="flex-1 flex items-center px-3 py-2 text-left min-w-0"
                      onClick={() => {
                        navigate(`/${project.id}`);
                      }}
                    >
                      <FileText className="w-4 h-4 text-gray-400 mr-2 flex-shrink-0" />
                      <span className="truncate flex-1">{project.name}</span>
                    </button>

                    {/* More Options Popover */}
                    <Popover
                      open={openPopoverId === project.id}
                      onOpenChange={(open) => setOpenPopoverId(open ? project.id : null)}
                    >
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${project.name} 更多操作`}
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
                              className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-sm"
                              onClick={() => handleOpenDuplicateDialog(project)}
                            >
                              <Copy className="w-4 h-4" />
                              <span>复制</span>
                            </button>
                          )}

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

        {/* 底部：管理入口 + 展开/收起按钮 */}
        <div>
          {/* 管理员入口 - 仅管理员可见 */}
          {currentUser?.isAdmin && (
            <div className="px-2 py-1 border-t border-gray-200">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={`${collapsed ? 'w-full' : 'w-full justify-start'} h-8 text-primary hover:text-primary hover:bg-primary/10`}
                    onClick={() => navigate('/admin')}
                  >
                    {collapsed ? (
                      <Shield className="h-4 w-4" />
                    ) : (
                      <>
                        <Shield className="h-4 w-4 mr-2" />
                        <span className="text-sm">系统监控</span>
                      </>
                    )}
                  </Button>
                </TooltipTrigger>
                {collapsed && <TooltipContent side="right">系统监控</TooltipContent>}
              </Tooltip>
            </div>
          )}

          {/* 帮助文档入口 */}
          <div className={`px-2 py-1 ${!currentUser?.isAdmin ? 'border-t border-gray-200' : ''}`}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className={`${collapsed ? 'w-full' : 'w-full justify-start'} h-8 text-gray-600 hover:text-gray-900 relative`}
                  onClick={handleOpenDocs}
                >
                  {collapsed ? (
                    <>
                      <BookOpen className="h-4 w-4" />
                      {!hasViewedDocs && <span className="absolute top-1 right-1 w-2 h-2 bg-blue-500 rounded-full" />}
                    </>
                  ) : (
                    <>
                      <BookOpen className="h-4 w-4 mr-2" />
                      <span className="text-sm flex-1 text-left">文档中心</span>
                      <ExternalLink className="h-3 w-3 opacity-50" />
                      {!hasViewedDocs && <span className="absolute top-1 right-1 w-2 h-2 bg-blue-500 rounded-full" />}
                    </>
                  )}
                </Button>
              </TooltipTrigger>
              {collapsed && <TooltipContent side="right">文档中心</TooltipContent>}
            </Tooltip>
          </div>

          {/* OpenAPI 接口文档入口 */}
          <div className="px-2 py-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className={`${collapsed ? 'w-full' : 'w-full justify-start'} h-8 text-gray-600 hover:text-gray-900`}
                  onClick={() => window.open('/api/v1/docs', '_blank')}
                >
                  {collapsed ? (
                    <Code2 className="h-4 w-4" />
                  ) : (
                    <>
                      <Code2 className="h-4 w-4 mr-2" />
                      <span className="text-sm flex-1 text-left">API 文档</span>
                      <ExternalLink className="h-3 w-3 opacity-50" />
                    </>
                  )}
                </Button>
              </TooltipTrigger>
              {collapsed && <TooltipContent side="right">API 文档</TooltipContent>}
            </Tooltip>
          </div>

          {/* 展开/收起按钮 */}
          <div className="h-10 px-2 flex items-center border-t border-gray-200">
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
              {collapsed && <TooltipContent side="right">展开侧边栏</TooltipContent>}
            </Tooltip>
          </div>
        </div>

        {/* Create Project Dialog */}
        <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>新建项目</DialogTitle>
              <DialogDescription>请输入新项目名称</DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Input
                placeholder="项目名称..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') handleCreateProject();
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
              <DialogDescription>请输入「{projectToRename?.name}」的新名称</DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Input
                placeholder="新项目名称..."
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') handleRenameProject();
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
              <DialogDescription>确定要删除「{projectToDelete?.name}」吗？此操作无法撤销。</DialogDescription>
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

        {/* Duplicate Project Dialog */}
        <Dialog
          open={duplicateDialogOpen}
          onOpenChange={(open) => {
            if (!duplicating) setDuplicateDialogOpen(open);
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>复制项目</DialogTitle>
              <DialogDescription>
                基于「{projectToDuplicate?.name}」创建一个新项目（字段与视图配置会一并复制）
              </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
              <Input
                placeholder="新项目名称..."
                value={duplicateName}
                onChange={(e) => setDuplicateName(e.target.value)}
                onKeyDown={(e) => {
                  if (!e.nativeEvent.isComposing && e.keyCode !== 229 && e.key === 'Enter') handleDuplicateProject();
                }}
                autoFocus
              />
              <div className="flex items-center justify-between rounded-lg border border-gray-200 p-3">
                <div>
                  <div className="text-sm font-medium text-gray-800">同时复制数据行</div>
                  <div className="text-xs text-gray-500 mt-0.5">关闭则只复制字段与视图结构，不复制数据</div>
                </div>
                <Switch
                  checked={duplicateIncludeData}
                  onCheckedChange={setDuplicateIncludeData}
                  disabled={duplicating}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDuplicateDialogOpen(false)} disabled={duplicating}>
                取消
              </Button>
              <Button onClick={handleDuplicateProject} disabled={!duplicateName.trim() || duplicating}>
                {duplicating ? '创建中...' : '创建副本'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
