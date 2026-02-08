'use client';

import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { Users, FileText, Clock, AlertCircle, CheckCircle2, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppStore } from '@/lib/store';
import { AuthDialog } from '@/components/AuthDialog';

interface InviteInfo {
  projectId: string;
  projectName: string;
  projectDescription?: string;
  rowCount: number;
  memberCount: number;
  inviter: {
    id: string;
    name: string;
    avatar: string | null;
  };
  expiresAt: string | null;
  isValid: boolean;
  invalidReason: 'expired' | 'disabled' | 'max_uses' | 'not_found' | null;
}

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const { currentUser, loadProjects } = useAppStore();
  
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [pendingAccept, setPendingAccept] = useState(false); // 用户点击加入后等待登录

  // 获取邀请信息
  useEffect(() => {
    const fetchInviteInfo = async () => {
      try {
        const res = await fetch(`/api/invite/${token}`);
        const data = await res.json();
        
        if (data.success) {
          setInviteInfo(data.data);
        } else {
          setError(data.error || '获取邀请信息失败');
        }
      } catch (err) {
        setError('网络错误，请重试');
      } finally {
        setLoading(false);
      }
    };

    fetchInviteInfo();
  }, [token]);

  // 接受邀请
  const handleAccept = async () => {
    if (!currentUser) {
      setPendingAccept(true); // 标记用户想要加入，等待登录后自动加入
      setShowAuthDialog(true);
      return;
    }

    setAccepting(true);
    try {
      const authToken = localStorage.getItem('data_canvas_token');
      const res = await fetch(`/api/invite/${token}/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
        }
      });
      const data = await res.json();
      
      if (data.success) {
        if (data.data.alreadyMember) {
          alert('你已经是该项目的成员了，即将跳转到项目页面');
        }
        // 刷新项目列表后再跳转，确保新项目出现在列表中
        await loadProjects();
        router.push(`/${data.data.projectId}`);
      } else {
        setError(data.error || '加入项目失败');
      }
    } catch (err) {
      setError('网络错误，请重试');
    } finally {
      setAccepting(false);
      setPendingAccept(false);
    }
  };

  // 登录/注册成功后，如果用户之前点击了加入按钮，则自动接受邀请
  useEffect(() => {
    if (currentUser && inviteInfo?.isValid && pendingAccept && !accepting) {
      // 用户刚登录且之前点击了加入按钮
      handleAccept();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, inviteInfo?.isValid, pendingAccept]);

  // 格式化过期时间
  const formatExpiresAt = (expiresAt: string | null) => {
    if (!expiresAt) return '永不过期';
    const date = new Date(expiresAt);
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  // 获取失效原因文本
  const getInvalidReasonText = (reason: string | null) => {
    switch (reason) {
      case 'expired':
        return '邀请链接已过期';
      case 'disabled':
        return '邀请链接已被禁用';
      case 'max_uses':
        return '邀请链接已达到最大使用次数';
      case 'not_found':
        return '邀请链接不存在';
      default:
        return '邀请链接无效';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-gray-500">加载中...</p>
        </div>
      </div>
    );
  }

  if (error || !inviteInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mb-4">
              <AlertCircle className="w-8 h-8 text-red-500" />
            </div>
            <CardTitle className="text-xl">邀请链接无效</CardTitle>
            <CardDescription>{error || '无法获取邀请信息'}</CardDescription>
          </CardHeader>
          <CardFooter className="flex justify-center">
            <Button variant="outline" onClick={() => router.push('/')}>
              返回首页
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  // 链接无效
  if (!inviteInfo.isValid) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mb-4">
              <AlertCircle className="w-8 h-8 text-yellow-500" />
            </div>
            <CardTitle className="text-xl">{getInvalidReasonText(inviteInfo.invalidReason)}</CardTitle>
            <CardDescription>
              请联系项目管理员获取新的邀请链接
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex justify-center">
            <Button variant="outline" onClick={() => router.push('/')}>
              返回首页
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <CheckCircle2 className="w-8 h-8 text-primary" />
          </div>
          <CardTitle className="text-xl">项目邀请</CardTitle>
          <CardDescription>
            你收到了一个项目邀请
          </CardDescription>
        </CardHeader>
        
        <CardContent className="space-y-6">
          {/* 邀请人信息 */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
            <Avatar className="h-10 w-10">
              <AvatarImage src={inviteInfo.inviter.avatar || undefined} />
              <AvatarFallback>
                {inviteInfo.inviter.name.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium">{inviteInfo.inviter.name}</p>
              <p className="text-sm text-gray-500">邀请你加入项目</p>
            </div>
          </div>

          {/* 项目信息 */}
          <div className="p-4 border rounded-lg space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />
              <span className="font-semibold text-lg">{inviteInfo.projectName}</span>
            </div>
            <div className="flex items-center gap-4 text-sm text-gray-500">
              <span className="flex items-center gap-1">
                <FileText className="w-4 h-4" />
                {inviteInfo.rowCount} 行数据
              </span>
              <span className="flex items-center gap-1">
                <Users className="w-4 h-4" />
                {inviteInfo.memberCount} 位协作者
              </span>
            </div>
          </div>

          {/* 角色说明 */}
          <div className="text-center text-sm text-gray-500">
            加入后，你将以 <span className="font-medium text-primary">编辑者</span> 身份参与协作
          </div>

          {/* 过期时间 */}
          {inviteInfo.expiresAt && (
            <div className="flex items-center justify-center gap-2 text-xs text-gray-400">
              <Clock className="w-3 h-3" />
              <span>链接有效期至 {formatExpiresAt(inviteInfo.expiresAt)}</span>
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-3">
          {currentUser ? (
            <>
              <Button 
                className="w-full" 
                onClick={handleAccept}
                disabled={accepting}
              >
                {accepting ? '加入中...' : '加入项目'}
              </Button>
              <Button 
                variant="ghost" 
                className="w-full text-gray-500"
                onClick={() => router.push('/')}
              >
                取消
              </Button>
            </>
          ) : (
            <>
              <Button 
                className="w-full" 
                onClick={() => setShowAuthDialog(true)}
              >
                <LogIn className="w-4 h-4 mr-2" />
                登录后加入
              </Button>
              <p className="text-xs text-gray-400 text-center">
                需要登录才能加入项目
              </p>
            </>
          )}
        </CardFooter>
      </Card>

      {/* 登录/注册对话框 */}
      <AuthDialog 
        open={showAuthDialog} 
        onOpenChange={setShowAuthDialog}
        defaultMode="login"
      />
    </div>
  );
}
