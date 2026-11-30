'use client';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { BRAND_DISCUSSIONS_URL, BRAND_ISSUES_URL } from '@/lib/brand';
import { FileText, Headphones, MessageCircle } from 'lucide-react';

/**
 * 帮助与反馈浮窗组件
 * 固定在页面右下角，点击展开菜单（支持通过 NEXT_PUBLIC_SUPPORT_URL 覆盖）
 */
export function CustomerServiceFloat() {
  const supportUrl = process.env.NEXT_PUBLIC_SUPPORT_URL || BRAND_DISCUSSIONS_URL;
  const feedbackUrl = process.env.NEXT_PUBLIC_FEEDBACK_URL || BRAND_ISSUES_URL;

  const handleContactService = () => {
    window.open(supportUrl, '_blank', 'noopener,noreferrer');
  };

  const handleFeedback = () => {
    window.open(feedbackUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            className="h-10 px-4 bg-white hover:bg-gray-50 text-gray-700 border shadow-lg rounded-full flex items-center gap-2 transition-[background-color,box-shadow] hover:shadow-xl"
            variant="outline"
          >
            <Headphones className="w-4 h-4" />
            <span className="text-sm font-medium">帮助</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-44 p-1" side="top" align="end" sideOffset={8}>
          <div className="flex flex-col">
            <button
              onClick={handleContactService}
              className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-md transition-colors text-left"
            >
              <MessageCircle className="w-4 h-4" />
              联系客服
            </button>
            <button
              onClick={handleFeedback}
              className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-md transition-colors text-left"
            >
              <FileText className="w-4 h-4" />
              问题反馈
            </button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
