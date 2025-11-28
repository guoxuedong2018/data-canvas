'use client';

import { useState, useMemo } from 'react';
import { Search, Plus, RefreshCw, Users } from 'lucide-react';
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

export function Sidebar() {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const { projects, currentProjectId, createProject, switchProject, currentUser } = useAppStore();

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

  return (
    <div className="w-52 bg-gray-50 border-r border-gray-200 flex flex-col h-full">
      {/* Logo */}
      <div className="p-4 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-blue-500 rounded flex items-center justify-center text-white text-xs font-bold">
            ON
          </div>
          <span className="font-semibold">easyAnnotate</span>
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
              return (
                <Button
                  key={project.id}
                  variant="ghost"
                  className={`w-full justify-start text-sm font-normal ${
                    currentProjectId === project.id
                      ? 'bg-gray-200 hover:bg-gray-200'
                      : 'hover:bg-gray-100'
                  }`}
                  onClick={() => switchProject(project.id)}
                >
                  <span className="mr-2">{isShared ? '👥' : '📄'}</span>
                  <span className="truncate flex-1 text-left">{project.name}</span>
                  {project.isCollaborative && (
                    <Users className="w-3 h-3 text-blue-500 ml-1 flex-shrink-0" />
                  )}
                </Button>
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
    </div>
  );
}
