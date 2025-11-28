'use client';

import { useState, useMemo } from 'react';
import { Search, Plus, RefreshCw, Users, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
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

export function Sidebar() {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [projectToRename, setProjectToRename] = useState<{ id: string; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<{ id: string; name: string } | null>(null);
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);
  const { projects, currentProjectId, createProject, switchProject, deleteProject, renameProject, currentUser } = useAppStore();

  // 过滤出当前用户可访问的项目（自己创建的 + 被邀请加入的）
  const accessibleProjects = useMemo(() => {
    if (!currentUser) return projects; // 未登录时显示所有项目（兼容旧数据）
    
    const filtered = projects.filter(project => {
      // 项目创建者（owner）
      if (project.owner === currentUser.id) return true;
      // 没有 owner 的旧项目，显示给所有人
      if (!project.owner) return true;
      // 是项目成员
      if (project.members?.some(m => m.userId === currentUser.id)) return true;
      return false;
    });
    
    // 去重：确保每个项目 ID 只出现一次
    const seen = new Set<string>();
    return filtered.filter(project => {
      if (seen.has(project.id)) return false;
      seen.add(project.id);
      return true;
    });
  }, [projects, currentUser]);

  const handleCreateProject = () => {
    if (newProjectName.trim()) {
      createProject(newProjectName.trim());
      setNewProjectName('');
      setCreateDialogOpen(false);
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
      await deleteProject(projectToDelete.id);
      setDeleteDialogOpen(false);
      setProjectToDelete(null);
    }
  };

  return (
    <div className="w-52 bg-gray-50 border-r border-gray-200 flex flex-col h-full">
      {/* Logo */}
      <div className="p-4 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-blue-500 rounded flex items-center justify-center text-white text-xs font-bold">
            ON
          </div>
          <span className="font-semibold">EasyAnnotation</span>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-gray-400" />
          <Input
            placeholder="Search agents"
            className="pl-8 h-9 text-sm"
          />
          <Button variant="ghost" size="sm" className="absolute right-1 top-1 h-7 w-7 p-0">
            <RefreshCw className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="absolute right-8 top-1 h-7 w-7 p-0"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Project List */}
      <div className="flex-1 px-3 py-2 overflow-y-auto">
        <div className="space-y-1">
          {accessibleProjects.length === 0 ? (
            <div className="text-xs text-gray-500 text-center py-4">
              No projects yet
            </div>
          ) : (
            accessibleProjects.map(project => {
              const isShared = project.owner && project.owner !== currentUser?.id;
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
                    onClick={() => switchProject(project.id)}
                  >
                    <span className="mr-2 flex-shrink-0">{isShared ? '👥' : '📄'}</span>
                    <span className="truncate flex-1">{project.name}</span>
                    {project.isCollaborative && (
                      <Users className="w-3 h-3 text-blue-500 ml-1 flex-shrink-0" />
                    )}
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
                              <div className="text-xs text-gray-400">No description</div>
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
                          <span>Rename</span>
                        </button>
                        
                        {isOwner && (
                          <button
                            type="button"
                            className="flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-sm"
                            onClick={() => handleOpenDeleteDialog(project)}
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Delete</span>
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

      {/* Create Project Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Project</DialogTitle>
            <DialogDescription>
              Enter a name for your new project.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Project name..."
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
              Cancel
            </Button>
            <Button onClick={handleCreateProject} disabled={!newProjectName.trim()}>
              Create Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Project Dialog */}
      <Dialog open={renameDialogOpen} onOpenChange={setRenameDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename Project</DialogTitle>
            <DialogDescription>
              Enter a new name for &quot;{projectToRename?.name}&quot;.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="New project name..."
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
              Cancel
            </Button>
            <Button 
              onClick={handleRenameProject} 
              disabled={!renameValue.trim() || renameValue.trim() === projectToRename?.name}
            >
              Rename
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Project Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &quot;{projectToDelete?.name}&quot;? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteProject}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
