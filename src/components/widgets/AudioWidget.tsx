'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { type UrlExpirationResult, checkUrlExpiration, formatExpireTime } from '@/lib/urlExpiration';
import { AlertTriangle, Loader2, Music, Pause, Play, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface AudioWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  autoPlay?: boolean;
  onAutoPlayChange?: (autoPlay: boolean) => void;
}

export function AudioWidget({ fieldName, value, onChange, autoPlay = false, onAutoPlayChange }: AudioWidgetProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isMountedRef = useRef(true);
  const currentUrlRef = useRef<string>('');
  const prevValueRef = useRef<string>('');
  const hasAutoPlayedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [urlExpiration, setUrlExpiration] = useState<UrlExpirationResult | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    if (value) {
      const result = checkUrlExpiration(value);
      setUrlExpiration(result);
    } else {
      setUrlExpiration(null);
    }
  }, [value]);

  const formatTime = (seconds: number): string => {
    if (!Number.isFinite(seconds) || Number.isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const loadAudio = useCallback(
    (url: string) => {
      if (!url || !isMountedRef.current) return;
      if (url === currentUrlRef.current && isReady) return;

      const expirationCheck = checkUrlExpiration(url);
      if (expirationCheck.isExpired) {
        setError(expirationCheck.message || '资源链接已过期');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setIsReady(false);
      setError(null);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
      currentUrlRef.current = url;

      // 清理旧的 audio 元素
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      }

      // 创建新的 audio 元素
      const audio = document.createElement('audio');
      audio.preload = 'metadata';

      const handleError = () => {
        if (!isMountedRef.current || currentUrlRef.current !== url) return;

        const audioError = audio.error;
        if (audioError) {
          switch (audioError.code) {
            case MediaError.MEDIA_ERR_ABORTED:
              return;
            case MediaError.MEDIA_ERR_NETWORK:
              setError('网络错误，无法加载音频');
              break;
            case MediaError.MEDIA_ERR_DECODE:
              setError('音频解码失败');
              break;
            case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
              setError('音频格式不支持或链接无效');
              break;
            default:
              setError('无法加载音频文件');
          }
        } else {
          setError('无法加载音频文件');
        }
        setIsLoading(false);
        setIsReady(false);
      };

      const handleCanPlay = () => {
        if (!isMountedRef.current || currentUrlRef.current !== url) return;
        setIsReady(true);
        setIsLoading(false);
        setDuration(audio.duration);
        setError(null);
      };

      const handleTimeUpdate = () => {
        if (!isMountedRef.current) return;
        setCurrentTime(audio.currentTime);
      };

      const handleEnded = () => {
        if (!isMountedRef.current) return;
        setIsPlaying(false);
        setCurrentTime(0);
      };

      const handlePlay = () => {
        if (!isMountedRef.current) return;
        setIsPlaying(true);
      };

      const handlePause = () => {
        if (!isMountedRef.current) return;
        setIsPlaying(false);
      };

      audio.addEventListener('error', handleError);
      audio.addEventListener('canplay', handleCanPlay, { once: true });
      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('ended', handleEnded);
      audio.addEventListener('play', handlePlay);
      audio.addEventListener('pause', handlePause);

      audioRef.current = audio;
      audio.src = url;
    },
    [isReady],
  );

  // 初始化和清理
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current = null;
      }
    };
  }, []);

  // URL 变化时加载，并处理自动播放
  useEffect(() => {
    const valueChanged = value !== prevValueRef.current;
    prevValueRef.current = value;

    if (value) {
      loadAudio(value);
      // 当 value 变化（切换数据）且开启自动播放时，标记需要自动播放
      if (valueChanged && autoPlay) {
        hasAutoPlayedRef.current = false;
      }
    } else {
      setIsReady(false);
      setError(null);
      setCurrentTime(0);
      setDuration(0);
      currentUrlRef.current = '';
      hasAutoPlayedRef.current = false;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
    }
  }, [value, loadAudio, autoPlay]);

  // 自动播放逻辑：当音频准备好且开启自动播放时触发
  useEffect(() => {
    if (autoPlay && isReady && !hasAutoPlayedRef.current && audioRef.current) {
      hasAutoPlayedRef.current = true;
      audioRef.current.play().catch(() => {
        // 浏览器可能阻止自动播放，静默处理
      });
    }
  }, [autoPlay, isReady]);

  const togglePlay = () => {
    if (!audioRef.current || !isReady) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
  };

  const restart = () => {
    if (!audioRef.current || !isReady) return;
    audioRef.current.currentTime = 0;
    audioRef.current.play();
  };

  const toggleMute = () => {
    if (!audioRef.current) return;
    const newMuted = !isMuted;
    audioRef.current.muted = newMuted;
    setIsMuted(newMuted);
  };

  const _handleSeek = (value: number[]) => {
    if (!audioRef.current || !isReady) return;
    const newTime = value[0];
    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  // 计算进度百分比
  const _progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700">{fieldName}</CardTitle>
          <div className="flex items-center gap-2">
            {urlExpiration && (urlExpiration.isExpired || urlExpiration.message) && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div
                      className={`flex items-center gap-1 ${urlExpiration.isExpired ? 'text-red-500' : 'text-yellow-500'}`}
                    >
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>
                      {urlExpiration.message ||
                        (urlExpiration.expireTime ? formatExpireTime(urlExpiration.expireTime) : '链接状态异常')}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            {/* 设置按钮 */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={showSettings ? 'secondary' : 'ghost'}
                    size="icon"
                    aria-label="播放设置"
                    className="h-6 w-6"
                    onClick={() => setShowSettings(!showSettings)}
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>播放设置</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>
        {/* 设置面板 */}
        {showSettings && (
          <div className="mt-2 p-2 bg-gray-50 rounded-md border">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-600">切换数据时自动播放</span>
              <Switch
                checked={autoPlay}
                onCheckedChange={(checked) => onAutoPlayChange?.(checked)}
                className="scale-75"
              />
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-3 min-h-0 overflow-hidden">
        {/* 播放器区域 */}
        <div className="flex-1 rounded-lg border border-gray-200 overflow-hidden bg-gray-50 flex flex-col items-center justify-center min-h-[100px] p-4">
          {!value ? (
            <div className="text-gray-400 flex flex-col items-center gap-2">
              <Music className="w-8 h-8" />
              <span className="text-xs">No audio</span>
            </div>
          ) : error ? (
            <div className="text-red-400 flex flex-col items-center gap-2">
              <Music className="w-8 h-8" />
              <span className="text-xs text-center">{error}</span>
            </div>
          ) : isLoading ? (
            <div className="text-gray-400 flex flex-col items-center gap-2">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span className="text-xs">加载中...</span>
            </div>
          ) : (
            <div className="w-full space-y-3">
              {/* 进度条 */}
              <div
                className="w-full h-2 bg-gray-200 rounded-full cursor-pointer relative"
                onClick={(e) => {
                  if (!audioRef.current || !isReady || !duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = e.clientX - rect.left;
                  const percentage = x / rect.width;
                  const newTime = percentage * duration;
                  audioRef.current.currentTime = newTime;
                  setCurrentTime(newTime);
                }}
              >
                <div
                  className="h-full bg-blue-500 rounded-full transition-[width]"
                  style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                />
              </div>

              {/* 控制按钮 */}
              <div className="flex items-center justify-center gap-2">
                <Button variant="ghost" size="icon" aria-label="重新播放" className="h-8 w-8" onClick={restart}>
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={isPlaying ? '暂停' : '播放'}
                  className="h-10 w-10"
                  onClick={togglePlay}
                >
                  {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={isMuted ? '取消静音' : '静音'}
                  className="h-8 w-8"
                  onClick={toggleMute}
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </Button>
              </div>

              {/* 时间显示 */}
              <div className="text-center text-xs text-gray-500 font-mono">
                {formatTime(currentTime)} / {formatTime(duration)}
              </div>
            </div>
          )}
        </div>

        {/* URL Input - 展示类组件，始终禁用编辑 */}
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Audio URL (mp3, wav, ogg...)"
          className="text-xs flex-shrink-0 bg-gray-50"
          disabled
          readOnly
        />
      </CardContent>
    </Card>
  );
}
