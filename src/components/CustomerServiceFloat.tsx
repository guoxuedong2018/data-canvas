'use client';

import { Headphones, MessageCircle, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

/**
 * 客服浮窗组件
 * 固定在页面右下角，点击展开菜单
 */
export function CustomerServiceFloat() {
  const handleContactService = () => {
    // 打开钉钉客服对话
    window.open('dingtalk://dingtalkclient/page/singleconversation?uid=5695241982', '_blank');
  };

  const handleFeedback = () => {
    // 打开问题反馈表单
    window.open('https://alidocs.dingtalk.com/notable/share/form/v01Pd6l2Z7yB7g4Vl7M_hERWDMS_yvAaXG1', '_blank');
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            className="h-10 px-4 bg-white hover:bg-gray-50 text-gray-700 border shadow-lg rounded-full flex items-center gap-2 transition-all hover:shadow-xl"
            variant="outline"
          >
            <Headphones className="w-4 h-4" />
            <span className="text-sm font-medium">帮助</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent 
          className="w-44 p-1" 
          side="top" 
          align="end"
          sideOffset={8}
        >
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
