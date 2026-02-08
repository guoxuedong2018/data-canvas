'use client';

import { useState, useEffect, useRef } from 'react';
import { Link2, Copy, Check, RefreshCw, Clock, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import { tokenManager } from '@/lib/api';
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

interface InviteLinkData {
  id: string;
  token: string;
  url: string;
  expiresAt: string | null;
  useCount: number;
  maxUses: number | null;
  isActive: boolean;
  createdAt: string;
}

export function ShareLinkButton() {
  const { currentProject, currentUser } = useAppStore();
  const [open, setOpen] = useState(false);
  const [linkData, setLinkData] = useState<InviteLinkData | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);
  
  // 追踪上一次的项目ID，用于检测项目切换
  const lastProjectIdRef = useRef<string | null>(null);
  // 追踪当前请求的版本，用于防止竞态条件
  const requestVersionRef = useRef(0);

  // 检查当前用户权限
  const currentUserMember = currentProject?.members?.find(m => m.userId === currentUser?.id);
  const canShare = currentUserMember?.role === 'owner' || currentUserMember?.role === 'editor';

  // 获取或生成邀请链接
  const fetchOrGenerateLink = async (version: number) => {
    if (!currentProject?.id || !currentUser?.id) {
      return;
    }
    
    setLoading(true);
    
    try {
      // 先尝试获取现有链接
      const authToken = tokenManager.getAccessToken();
      const res = await fetch(`/api/projects/${currentProject.id}/invite-link`, {
        headers: authToken ? {
          'Authorization': `Bearer ${authToken}`
        } : {}
      });
      
      // 检查请求是否已过期（被新请求取代）
      if (requestVersionRef.current !== version) {
        return;
      }
      
      const data = await res.json();
      
      if (!res.ok) {
        console.error('Failed to get invite link:', data.error);
        if (res.status === 403 || res.status === 401) {
          return;
        }
      } else if (data.success && data.data) {
        // 检查链接是否有效
        const link = data.data as InviteLinkData;
        const now = new Date();
        const expiresAt = link.expiresAt ? new Date(link.expiresAt) : null;
        const isValid = link.isActive && 
          (!expiresAt || expiresAt > now) &&
          (!link.maxUses || link.useCount < link.maxUses);
        
        if (isValid) {
          setLinkData(link);
          return;
        }
      }
      
      // 再次检查请求是否已过期
      if (requestVersionRef.current !== version) {
        return;
      }
      
      // 没有有效链接，自动生成新链接
      const genRes = await fetch(`/api/projects/${currentProject.id}/invite-link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({})
      });
      
      // 最后一次检查
      if (requestVersionRef.current !== version) {
        return;
      }
      
      const genData = await genRes.json();
      
      if (!genRes.ok) {
        console.error('Failed to generate invite link:', genData.error);
        return;
      }
      
      if (genData.success && genData.data) {
        setLinkData(genData.data);
      }
    } catch (err) {
      console.error('Failed to fetch/generate invite link:', err);
    } finally {
      // 只有当前请求版本匹配时才更新 loading 状态
      if (requestVersionRef.current === version) {
        setLoading(false);
      }
    }
  };

  // 打开时获取或生成链接，项目切换时清空数据
  useEffect(() => {
    const projectId = currentProject?.id;
    
    // 检测项目切换
    if (projectId !== lastProjectIdRef.current) {
      lastProjectIdRef.current = projectId || null;
      setLinkData(null);
      // 如果弹窗已打开且切换了项目，需要重新获取
      if (open && projectId && currentUser?.id) {
        requestVersionRef.current += 1;
        fetchOrGenerateLink(requestVersionRef.current);
      }
      return;
    }
    
    // 弹窗打开时获取链接
    if (open && projectId && currentUser?.id && !linkData && !loading) {
      requestVersionRef.current += 1;
      fetchOrGenerateLink(requestVersionRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentProject?.id, currentUser?.id]);

  // 生成新链接
  const generateLink = async () => {
    if (!currentProject?.id || !currentUser?.id) return;
    
    setGenerating(true);
    try {
      const token = tokenManager.getAccessToken();
      const res = await fetch(`/api/projects/${currentProject.id}/invite-link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({})
      });
      const data = await res.json();
      console.log('[ShareLink] generateLink response:', { ok: res.ok, data });
      if (data.success && data.data) {
        setLinkData(data.data);
      } else {
        console.error('[ShareLink] generateLink failed:', data);
      }
    } catch (err) {
      console.error('Failed to generate invite link:', err);
    } finally {
      setGenerating(false);
    }
  };

  // 复制链接
  const copyLink = async () => {
    if (!linkData?.url) return;
    
    try {
      await navigator.clipboard.writeText(linkData.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      // 回退方案
      const textArea = document.createElement('textarea');
      textArea.value = linkData.url;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // 格式化过期时间
  const formatExpiresAt = (expiresAt: string | null) => {
    if (!expiresAt) return '永不过期';
    const date = new Date(expiresAt);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);
    
    if (diffMs < 0) return '已过期';
    if (diffDays > 0) return `${diffDays} 天后过期`;
    if (diffHours > 0) return `${diffHours} 小时后过期`;
    return '即将过期';
  };

  // 检查链接是否有效
  const isLinkValid = () => {
    if (!linkData) return false;
    if (!linkData.isActive) return false;
    if (linkData.expiresAt && new Date(linkData.expiresAt) < new Date()) return false;
    if (linkData.maxUses && linkData.useCount >= linkData.maxUses) return false;
    return true;
  };

  if (!canShare) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5 h-8 px-2">
                <Link2 className="w-4 h-4" />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>分享链接</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <PopoverContent className="w-80" align="end">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <Link2 className="w-4 h-4" />
              分享项目链接
            </h4>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-4">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
            </div>
          ) : linkData && isLinkValid() ? (
            // 有有效链接
            <div className="space-y-3">
              {/* 链接显示 */}
              <div className="flex items-center gap-2">
                <div className="flex-1 px-3 py-2 bg-gray-100 rounded-md text-sm text-gray-600 truncate font-mono">
                  {linkData.url}
                </div>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-shrink-0"
                        onClick={copyLink}
                      >
                        {copied ? (
                          <Check className="w-4 h-4 text-green-500" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{copied ? '已复制' : '复制链接'}</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>

              {/* 链接状态 */}
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatExpiresAt(linkData.expiresAt)}
                </span>
                <span>已使用 {linkData.useCount} 次</span>
              </div>

              {/* 重新生成按钮 */}
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-gray-500"
                onClick={generateLink}
                disabled={generating}
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${generating ? 'animate-spin' : ''}`} />
                重新生成链接
              </Button>

              {/* 说明文字 */}
              <p className="text-xs text-gray-400 text-center">
                通过链接加入的用户将成为编辑者
                <br />
                <span className="text-orange-400">重新生成后原链接将失效</span>
              </p>
            </div>
          ) : (
            // 生成链接失败的情况
            <div className="space-y-3">
              <div className="flex flex-col items-center py-4 text-gray-400">
                <AlertCircle className="w-8 h-8 mb-2" />
                <p className="text-sm">生成链接失败，请重试</p>
              </div>
              
              <Button
                className="w-full"
                onClick={generateLink}
                disabled={generating}
              >
                {generating ? (
                  <>
                    <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4 mr-2" />
                    重新生成
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
