'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Trash2, X, Plus, Check, Play, Maximize2, Minimize2, Info, Sparkles, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/lib/store';
import type { FieldType, FieldToolType, AIModelConfig, PythonCodeConfig } from '@/types';
import {
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface FieldConfigPanelProps {
  fieldId: string;
  onClose: () => void;
  onDuplicate: (fieldId: string) => void;
}

// 工具类型选项
const toolTypeOptions: { value: FieldToolType; label: string; icon: string; description: string }[] = [
  { value: 'user-input', label: '用户输入', icon: '✏️', description: '手动填写数据' },
  { value: 'ai-model', label: 'AI 模型', icon: '🤖', description: '调用 AI 自动生成' },
  { value: 'python', label: 'Python 服务', icon: '🐍', description: '调用外部 Python API' },
];

// AI 模型选项
const aiModelOptions = [
  { value: 'deepseek-chat', label: 'DeepSeek Chat', description: '通用对话模型' },
  { value: 'deepseek-coder', label: 'DeepSeek Coder', description: '代码生成模型' },
];

const displayFieldTypes: { value: FieldType; label: string; icon: string }[] = [
  { value: 'text', label: 'Text', icon: '📝' },
  { value: 'url', label: 'URL', icon: '🔗' },
  { value: 'image', label: 'Image', icon: '🖼️' },
  { value: 'video', label: 'Video', icon: '🎥' },
  { value: 'iframe', label: 'iFrame', icon: '📺' },
];

const inputFieldTypes: { value: FieldType; label: string; icon: string }[] = [
  { value: 'markdown', label: 'Markdown', icon: '📄' },
  { value: 'json', label: 'JSON', icon: '{}' },
  { value: 'single-select', label: 'Single Select', icon: '◎' },
  { value: 'multi-select', label: 'Multi Select', icon: '☑' },
  { value: 'number', label: 'Number', icon: '#' },
  { value: 'assignee', label: 'Assignee', icon: '👤' },
];

interface OptionsEditorProps {
  options: string[];
  onChange: (options: string[]) => void;
}

function OptionsEditor({ options, onChange }: OptionsEditorProps) {
  const [inputValue, setInputValue] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addOption = (value: string) => {
    const trimmed = value.trim();
    if (trimmed && !options.includes(trimmed)) {
      onChange([...options, trimmed]);
    }
    setInputValue('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !isComposing) {
      e.preventDefault();
      addOption(inputValue);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (pastedText.includes('\n')) {
      e.preventDefault();
      const newOptions = pastedText
        .split(/\r?\n/)
        .map(item => item.trim())
        .filter(item => item && !options.includes(item));
      if (newOptions.length) {
        onChange([...options, ...newOptions]);
      }
      setInputValue('');
    }
  };

  const removeOption = (index: number) => {
    const newOptions = [...options];
    newOptions.splice(index, 1);
    onChange(newOptions);
  };

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-gray-700 block">选项配置</label>
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1 p-2 bg-gray-50 rounded-md max-h-32 overflow-y-auto">
          {options.map((option, index) => (
            <Badge
              key={`${option}-${index}`}
              variant="secondary"
              className="pl-2 pr-1 py-1 flex items-center gap-1 text-xs"
            >
              <span>{option}</span>
              <button
                type="button"
                onClick={() => removeOption(index)}
                className="hover:bg-gray-300 rounded p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={() => setIsComposing(false)}
          placeholder="输入选项，按回车添加"
          className="h-8 text-xs flex-1"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2"
          onClick={() => addOption(inputValue)}
          disabled={!inputValue.trim()}
        >
          <Plus className="w-4 h-4" />
        </Button>
      </div>
      <p className="text-[10px] text-gray-500">支持粘贴多行文本，自动拆分为多个选项</p>
    </div>
  );
}

export function FieldConfigPanel({ fieldId, onClose, onDuplicate }: FieldConfigPanelProps) {
  const { currentProject, updateFieldDefinition, deleteField } = useAppStore();
  const [nameValue, setNameValue] = useState('');
  const [typeValue, setTypeValue] = useState<FieldType>('text');
  const [isPinnedValue, setIsPinnedValue] = useState(false);
  const [optionsValue, setOptionsValue] = useState<string[]>([]);
  
  // 工具类型
  const [toolType, setToolType] = useState<FieldToolType>('user-input');
  
  // AI 配置
  const [aiModel, setAiModel] = useState<AIModelConfig['model']>('deepseek-chat');
  const [aiSystemPrompt, setAiSystemPrompt] = useState('');
  const [aiUserPrompt, setAiUserPrompt] = useState('');
  const [aiTemperature, setAiTemperature] = useState(1);
  const [aiMaxTokens, setAiMaxTokens] = useState(2048);
  
  // Python 代码执行配置
  const [pythonCode, setPythonCode] = useState(`from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    # 从 input 中获取变量值
    # arg1 = input.get("arg1", "")
    
    # 处理逻辑
    result = "处理结果"
    
    return {"result": result}`);
  const [pythonInputVars, setPythonInputVars] = useState<Array<{name: string, fieldId: string}>>([]);
  const [pythonTimeout, setPythonTimeout] = useState(60);
  const [pythonCodeError, setPythonCodeError] = useState<string | null>(null);
  const [isPythonCodeValid, setIsPythonCodeValid] = useState(true);
  const codeEditorRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const fullscreenCodeEditorRef = useRef<HTMLTextAreaElement>(null);
  const fullscreenHighlightRef = useRef<HTMLDivElement>(null);
  const [isTestingPython, setIsTestingPython] = useState(false);
  const [pythonTestResult, setPythonTestResult] = useState<string | null>(null);
  const [isCodeEditorFullscreen, setIsCodeEditorFullscreen] = useState(false);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [autocompleteItems, setAutocompleteItems] = useState<string[]>([]);
  const [autocompletePosition, setAutocompletePosition] = useState({ top: 0, left: 0 });
  const [selectedAutocompleteIndex, setSelectedAutocompleteIndex] = useState(0);

  // Python 语法高亮 (One Light 亮色主题) - 使用 token 化方式避免嵌套问题
  const highlightPythonCode = (code: string) => {
    const configuredVars = pythonInputVars.map(v => v.name).filter(Boolean);
    
    // 定义 token 类型和对应的样式
    const tokens: Array<{start: number, end: number, className: string}> = [];
    
    // HTML 转义
    const escapeHtml = (str: string) => 
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    
    let match: RegExpExecArray | null;
    
    // 1. 先收集注释 token（优先级最高，注释内的内容不再解析）
    const commentRegex = /#.*$/gm;
    while ((match = commentRegex.exec(code)) !== null) {
      tokens.push({ start: match.index, end: match.index + match[0].length, className: 'text-[#a0a1a7] italic' });
    }
    
    // 检查位置是否已被占用
    const isOccupied = (start: number, end: number) => 
      tokens.some(t => !(end <= t.start || start >= t.end));
    
    // 2. 收集字符串 token（排除注释内的字符串）
    const stringRegex = /("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g;
    while ((match = stringRegex.exec(code)) !== null) {
      if (!isOccupied(match.index, match.index + match[0].length)) {
        tokens.push({ start: match.index, end: match.index + match[0].length, className: 'text-[#50a14f]' });
      }
    }
    
    // 关键字
    const keywordRegex = /\b(def|return|if|else|elif|for|while|try|except|finally|with|as|import|from|class|and|or|not|in|is|None|True|False|lambda|pass|break|continue|raise|yield|async|await)\b/g;
    while ((match = keywordRegex.exec(code)) !== null) {
      if (!isOccupied(match.index, match.index + match[0].length)) {
        tokens.push({ start: match.index, end: match.index + match[0].length, className: 'text-[#a626a4] font-medium' });
      }
    }
    
    // 内置类型（在 : 或 -> 之后）
    const typeRegex = /(?::\s*|->\s*)(Dict|List|Any|str|int|float|bool|None|Optional|Union|Tuple)\b/g;
    while ((match = typeRegex.exec(code)) !== null) {
      const typeStart = match.index + match[0].indexOf(match[1]);
      const typeEnd = typeStart + match[1].length;
      if (!isOccupied(typeStart, typeEnd)) {
        tokens.push({ start: typeStart, end: typeEnd, className: 'text-[#0184bc]' });
      }
    }
    
    // 内置函数
    const builtinRegex = /\b(print|len|range|str|int|float|list|dict|set|tuple|open|type|isinstance|hasattr|getattr|setattr|get)\b(?=\s*\()/g;
    while ((match = builtinRegex.exec(code)) !== null) {
      if (!isOccupied(match.index, match.index + match[1].length)) {
        tokens.push({ start: match.index, end: match.index + match[1].length, className: 'text-[#4078f2]' });
      }
    }
    
    // 函数名（def 后面的标识符）
    const funcDefRegex = /\bdef\s+(\w+)/g;
    while ((match = funcDefRegex.exec(code)) !== null) {
      const nameStart = match.index + match[0].indexOf(match[1]);
      const nameEnd = nameStart + match[1].length;
      if (!isOccupied(nameStart, nameEnd)) {
        tokens.push({ start: nameStart, end: nameEnd, className: 'text-[#4078f2]' });
      }
    }
    
    // self
    const selfRegex = /\b(self)\b/g;
    while ((match = selfRegex.exec(code)) !== null) {
      if (!isOccupied(match.index, match.index + match[0].length)) {
        tokens.push({ start: match.index, end: match.index + match[0].length, className: 'text-[#e45649]' });
      }
    }
    
    // input（作为参数名）
    const inputRegex = /\b(input)\b(?!\s*:)/g;
    while ((match = inputRegex.exec(code)) !== null) {
      if (!isOccupied(match.index, match.index + match[0].length)) {
        tokens.push({ start: match.index, end: match.index + match[0].length, className: 'text-[#e45649]' });
      }
    }
    
    // 数字
    const numberRegex = /\b(\d+\.?\d*)\b/g;
    while ((match = numberRegex.exec(code)) !== null) {
      if (!isOccupied(match.index, match.index + match[0].length)) {
        tokens.push({ start: match.index, end: match.index + match[0].length, className: 'text-[#986801]' });
      }
    }
    
    // 按位置排序
    tokens.sort((a, b) => a.start - b.start);
    
    // 构建高亮后的 HTML
    let result = '';
    let lastEnd = 0;
    
    for (const token of tokens) {
      // 添加 token 之前的普通文本
      if (token.start > lastEnd) {
        result += escapeHtml(code.substring(lastEnd, token.start));
      }
      // 添加高亮的 token
      result += `<span class="${token.className}">${escapeHtml(code.substring(token.start, token.end))}</span>`;
      lastEnd = token.end;
    }
    
    // 添加剩余的普通文本
    if (lastEnd < code.length) {
      result += escapeHtml(code.substring(lastEnd));
    }
    
    return result;
  };

  // 处理自动补全
  const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setPythonCode(value);
    
    // 检查是否需要显示自动补全
    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = value.substring(0, cursorPos);
    
    // 检查 input.get(" 模式
    const getMatch = textBeforeCursor.match(/input\.get\s*\(\s*["']([^"']*)$/);
    if (getMatch && pythonInputVars.length > 0) {
      const typed = getMatch[1].toLowerCase();
      const matches = pythonInputVars
        .map(v => v.name)
        .filter(name => name && name.toLowerCase().startsWith(typed));
      
      if (matches.length > 0) {
        // 计算位置
        const lines = textBeforeCursor.split('\n');
        const lineNum = lines.length - 1;
        const colNum = lines[lines.length - 1].length;
        
        setAutocompleteItems(matches);
        setAutocompletePosition({ 
          top: (lineNum + 1) * 18 + 12,  // 行高约18px
          left: Math.min(colNum * 7.2 + 48, 280)  // 字符宽约7.2px，加上行号宽度
        });
        setShowAutocomplete(true);
        setSelectedAutocompleteIndex(0);
        return;
      }
    }
    
    setShowAutocomplete(false);
  };

  // 插入自动补全
  const insertAutocomplete = (item: string) => {
    if (!codeEditorRef.current) return;
    
    const cursorPos = codeEditorRef.current.selectionStart;
    const value = pythonCode;
    const textBeforeCursor = value.substring(0, cursorPos);
    
    // 找到要替换的部分
    const getMatch = textBeforeCursor.match(/input\.get\s*\(\s*["']([^"']*)$/);
    if (getMatch) {
      const replaceStart = cursorPos - getMatch[1].length;
      const newValue = value.substring(0, replaceStart) + item + value.substring(cursorPos);
      setPythonCode(newValue);
      
      // 设置光标位置
      setTimeout(() => {
        if (codeEditorRef.current) {
          const newPos = replaceStart + item.length;
          codeEditorRef.current.selectionStart = codeEditorRef.current.selectionEnd = newPos;
          codeEditorRef.current.focus();
        }
      }, 0);
    }
    
    setShowAutocomplete(false);
  };

  // 同步滚动（普通编辑器）
  const syncScroll = () => {
    if (codeEditorRef.current && highlightRef.current) {
      highlightRef.current.scrollTop = codeEditorRef.current.scrollTop;
      highlightRef.current.scrollLeft = codeEditorRef.current.scrollLeft;
    }
  };

  // 同步滚动（全屏编辑器）
  const syncFullscreenScroll = () => {
    if (fullscreenCodeEditorRef.current && fullscreenHighlightRef.current) {
      fullscreenHighlightRef.current.scrollTop = fullscreenCodeEditorRef.current.scrollTop;
      fullscreenHighlightRef.current.scrollLeft = fullscreenCodeEditorRef.current.scrollLeft;
    }
  };

  // 测试 Python 代码执行
  const handleTestPython = async () => {
    setIsTestingPython(true);
    setPythonTestResult(null);
    try {
      const firstRow = currentProject?.data[0];
      if (!firstRow) {
        setPythonTestResult('❌ 没有数据可供测试');
        return;
      }
      
      const response = await fetch('/api/execute/python', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-user-id': 'current-user',
        },
        body: JSON.stringify({
          projectId: currentProject?.id,
          fieldId,
          rowIds: [firstRow.id],
          config: {
            code: pythonCode,
            inputVariables: pythonInputVars,
            timeout: pythonTimeout,
          },
          mode: 'test',
        }),
      });
      
      const data = await response.json();
      if (data.results?.[0]?.success) {
        setPythonTestResult(`✅ ${data.results[0].output}`);
      } else {
        setPythonTestResult(`❌ ${data.results?.[0]?.error || data.error || '执行失败'}`);
      }
    } catch (error) {
      setPythonTestResult(`❌ ${error instanceof Error ? error.message : '测试失败'}`);
    } finally {
      setIsTestingPython(false);
    }
  };

  // Python 代码格式校验
  const validatePythonCode = (code: string) => {
    const errors: string[] = [];
    
    // 检查是否包含 main 函数
    if (!code.includes('def main(')) {
      errors.push('缺少 main 函数定义');
    }
    
    // 检查函数签名
    const mainMatch = code.match(/def\s+main\s*\(([^)]*)\)/);
    if (mainMatch) {
      const params = mainMatch[1];
      if (!params.includes('input')) {
        errors.push('main 函数需要 input 参数');
      }
    }
    
    // 检查是否有 return 语句
    if (!code.includes('return ')) {
      errors.push('main 函数需要 return 语句');
    }
    
    // 检查基本语法错误（简单检查缩进和括号）
    const lines = code.split('\n');
    let inFunction = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.match(/^def\s+main/)) {
        inFunction = true;
      }
      if (inFunction && line.trim() && !line.startsWith(' ') && !line.startsWith('\t') && !line.match(/^(def|class|import|from|#|@)/)) {
        if (i > 0 && lines[i-1].endsWith(':')) {
          errors.push(`第 ${i + 1} 行缩进可能有问题`);
        }
      }
    }
    
    // 检查括号匹配
    const openParens = (code.match(/\(/g) || []).length;
    const closeParens = (code.match(/\)/g) || []).length;
    if (openParens !== closeParens) {
      errors.push('括号不匹配');
    }
    
    const openBrackets = (code.match(/\[/g) || []).length;
    const closeBrackets = (code.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
      errors.push('方括号不匹配');
    }
    
    const openBraces = (code.match(/\{/g) || []).length;
    const closeBraces = (code.match(/\}/g) || []).length;
    if (openBraces !== closeBraces) {
      errors.push('花括号不匹配');
    }
    
    return errors;
  };

  // 代码变化时进行校验
  useEffect(() => {
    const errors = validatePythonCode(pythonCode);
    if (errors.length > 0) {
      setPythonCodeError(errors[0]);
      setIsPythonCodeValid(false);
    } else {
      setPythonCodeError(null);
      setIsPythonCodeValid(true);
    }
  }, [pythonCode]);
  
  // UI 状态
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isTestingAI, setIsTestingAI] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const field = currentProject?.fields.find(f => f.id === fieldId);

  // 获取其他字段用于变量引用
  const otherFields = currentProject?.fields.filter(f => f.id !== fieldId) || [];

  // 追踪是否已初始化，避免每次 field 对象变化都覆盖用户正在编辑的内容
  const initializedFieldIdRef = useRef<string | null>(null);

  useEffect(() => {
    // 只在 fieldId 变化时初始化（即打开不同字段的配置面板）
    // 如果是同一个 field 的对象引用变化（如 WebSocket 同步），不重新初始化
    if (!field || initializedFieldIdRef.current === fieldId) return;
    
    initializedFieldIdRef.current = fieldId;
    
    setNameValue(field.name);
    setTypeValue(field.type);
    setOptionsValue(field.config?.options || []);
    setIsPinnedValue(Boolean(field.isPinned));
    
    // 加载工具配置
    const tool = field.config?.tool || 'user-input';
    setToolType(tool);
    
    // 加载 AI 配置
    if (field.config?.aiConfig) {
      setAiModel(field.config.aiConfig.model);
      setAiSystemPrompt(field.config.aiConfig.systemPrompt || '');
      setAiUserPrompt(field.config.aiConfig.userPromptTemplate || '');
      setAiTemperature(field.config.aiConfig.temperature ?? 1);
      setAiMaxTokens(field.config.aiConfig.maxTokens ?? 2048);
    } else {
      // 重置为默认值
      setAiModel('deepseek-chat');
      setAiSystemPrompt('');
      setAiUserPrompt('');
      setAiTemperature(1);
      setAiMaxTokens(2048);
    }
    
    // 加载 Python 配置
    if (field.config?.pythonConfig) {
      setPythonCode(field.config.pythonConfig.code || `from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    # 从 input 中获取变量值
    # arg1 = input.get("arg1", "")
    
    # 处理逻辑
    result = "处理结果"
    
    return {"result": result}`);
      setPythonInputVars(field.config.pythonConfig.inputVariables || []);
      setPythonTimeout(field.config.pythonConfig.timeout ?? 30);
    } else {
      // 重置为默认值
      setPythonCode(`from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    # 从 input 中获取变量值
    # arg1 = input.get("arg1", "")
    
    # 处理逻辑
    result = "处理结果"
    
    return {"result": result}`);
      setPythonInputVars([]);
      setPythonTimeout(30);
    }
  }, [fieldId, field]);

  if (!currentProject || !field) return null;

  // 插入变量到 Prompt
  const insertVariable = (fieldName: string, target: 'system' | 'user') => {
    const variable = `{{${fieldName}}}`;
    if (target === 'system') {
      setAiSystemPrompt(prev => prev + variable);
    } else if (target === 'user') {
      setAiUserPrompt(prev => prev + variable);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const config: typeof field.config = {
        ...field.config,
        tool: toolType,
        options: optionsValue,
      };
      
      // 保存 AI 配置
      if (toolType === 'ai-model') {
        config.aiConfig = {
          model: aiModel,
          systemPrompt: aiSystemPrompt,
          userPromptTemplate: aiUserPrompt,
          temperature: aiTemperature,
          maxTokens: aiMaxTokens,
        };
      }
      
      // 保存 Python 配置
      if (toolType === 'python') {
        config.pythonConfig = {
          code: pythonCode,
          inputVariables: pythonInputVars,
          timeout: pythonTimeout,
        };
      }
      
      await updateFieldDefinition(fieldId, {
        name: nameValue.trim() || field.name,
        type: typeValue,
        componentType: getComponentType(typeValue),
        config,
        isPinned: isPinnedValue,
      });
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 800);
    } catch (error) {
      console.error('保存失败:', error);
    } finally {
      setIsSaving(false);
    }
  };

  // 测试 AI 生成（单条）
  const handleTestAI = async () => {
    setIsTestingAI(true);
    setTestResult(null);
    try {
      const firstRow = currentProject.data[0];
      if (!firstRow) {
        setTestResult('❌ 没有数据可供测试');
        return;
      }
      
      const response = await fetch('/api/execute/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: currentProject.id,
          fieldId,
          rowIds: [firstRow.id],
          config: {
            model: aiModel,
            systemPrompt: aiSystemPrompt,
            userPromptTemplate: aiUserPrompt,
            temperature: aiTemperature,
            maxTokens: aiMaxTokens,
          },
          mode: 'test',
        }),
      });
      
      const data = await response.json();
      if (data.results?.[0]?.success) {
        setTestResult(`✅ ${data.results[0].output}`);
      } else {
        setTestResult(`❌ ${data.results?.[0]?.error || data.error || '测试失败'}`);
      }
    } catch (error) {
      setTestResult(`❌ ${error instanceof Error ? error.message : '测试失败'}`);
    } finally {
      setIsTestingAI(false);
    }
  };

  const handleDelete = () => {
    if (window.confirm(`确定要删除字段 "${field.name}" 吗？`)) {
      deleteField(fieldId);
      onClose();
    }
  };

  const getComponentType = (type: FieldType): import('@/types').ComponentType => {
    switch (type) {
      case 'text':
        return 'textarea';
      case 'markdown':
        return 'markdown-editor';
      case 'image':
        return 'image-viewer';
      case 'video':
        return 'video-player';
      case 'iframe':
        return 'iframe-embed';
      case 'number':
        return 'number-input';
      case 'single-select':
        return 'select';
      case 'multi-select':
        return 'multi-select';
      case 'json':
        return 'json-editor';
      case 'assignee':
        return 'assignee-select';
      default:
        return 'input';
    }
  };

  const hasChanges =
    nameValue !== field.name ||
    typeValue !== field.type ||
    toolType !== (field.config?.tool || 'user-input') ||
    JSON.stringify(optionsValue) !== JSON.stringify(field.config?.options || []) ||
    isPinnedValue !== Boolean(field.isPinned) ||
    // AI 配置变化
    (toolType === 'ai-model' && (
      aiModel !== field.config?.aiConfig?.model ||
      aiSystemPrompt !== (field.config?.aiConfig?.systemPrompt || '') ||
      aiUserPrompt !== (field.config?.aiConfig?.userPromptTemplate || '')
    )) ||
    // Python 配置变化
    (toolType === 'python' && (
      pythonCode !== (field.config?.pythonConfig?.code || '') ||
      JSON.stringify(pythonInputVars) !== JSON.stringify(field.config?.pythonConfig?.inputVariables || []) ||
      pythonTimeout !== (field.config?.pythonConfig?.timeout ?? 30)
    ));

  return (
    <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[70vh] flex flex-col">
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 字段名称 */}
        <div>
          <label htmlFor="field-name" className="text-xs font-medium text-gray-700 block mb-1">
            字段名称
          </label>
          <Input
            id="field-name"
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            placeholder="例如：产品描述"
            className="h-8 text-xs"
          />
        </div>

        {/* 字段类型 */}
        <div>
          <label className="text-xs font-medium text-gray-700 block mb-1">字段类型</label>
          <Select value={typeValue} onValueChange={(v) => setTypeValue(v as FieldType)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="选择字段类型" />
            </SelectTrigger>
            <SelectContent>
              <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">信息展示</DropdownMenuLabel>
              {displayFieldTypes.map(option => (
                <SelectItem key={option.value} value={option.value} className="text-xs">
                  <span className="mr-2">{option.icon}</span>
                  {option.label}
                </SelectItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">数据输入</DropdownMenuLabel>
              {inputFieldTypes.map(option => (
                <SelectItem key={option.value} value={option.value} className="text-xs">
                  <span className="mr-2">{option.icon}</span>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 列置顶 */}
        <div className="flex items-start justify-between p-3 bg-gray-50 rounded">
          <div>
            <p className="text-xs font-medium text-gray-700">列置顶</p>
            <p className="text-[10px] text-gray-500">开启后字段固定在表格左侧</p>
          </div>
          <Switch checked={isPinnedValue} onCheckedChange={(checked) => setIsPinnedValue(checked)} />
        </div>

        {/* 选项配置（仅 select 类型） */}
        {(typeValue === 'single-select' || typeValue === 'multi-select') && (
          <OptionsEditor options={optionsValue} onChange={setOptionsValue} />
        )}

        {/* ========== 工具配置区 ========== */}
        <div className="space-y-3 pt-2 border-t">
          <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-500" />
            自动化工具
          </h3>

          {/* 工具类型选择 */}
          <div>
            <label className="text-xs font-medium text-gray-700 block mb-1">工具类型</label>
            <Select value={toolType} onValueChange={(v) => setToolType(v as FieldToolType)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {toolTypeOptions.map(option => (
                  <SelectItem key={option.value} value={option.value} className="text-xs">
                    <span className="mr-2">{option.icon}</span>
                    {option.label}
                    <span className="ml-2 text-gray-400">- {option.description}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* ========== AI 模型配置 ========== */}
          {toolType === 'ai-model' && (
            <div className="space-y-3 p-3 bg-blue-50 rounded-lg border border-blue-100">
              <div>
                <label className="text-xs font-medium text-gray-700 block mb-1">AI 模型</label>
                <Select value={aiModel} onValueChange={(v) => setAiModel(v as AIModelConfig['model'])}>
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {aiModelOptions.map(option => (
                      <SelectItem key={option.value} value={option.value} className="text-xs">
                        {option.label}
                        <span className="ml-2 text-gray-400">- {option.description}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-gray-700">系统提示词</label>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="w-3 h-3 text-gray-400 cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent>
                        <p className="text-xs max-w-[200px]">定义 AI 的角色和行为约束</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Textarea
                  value={aiSystemPrompt}
                  onChange={(e) => setAiSystemPrompt(e.target.value)}
                  placeholder="你是一个专业的内容生成助手..."
                  className="text-xs min-h-[60px] bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-gray-700">用户提示词模板</label>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="w-3 h-3 text-gray-400 cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent>
                        <p className="text-xs max-w-[200px]">{"使用 {{字段名}} 引用其他字段的值"}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Textarea
                  value={aiUserPrompt}
                  onChange={(e) => setAiUserPrompt(e.target.value)}
                  placeholder={"请根据以下信息生成描述：\n产品名称: {{产品名称}}\n分类: {{分类}}"}
                  className="text-xs min-h-[80px] bg-white font-mono"
                />
              </div>

              {/* 变量插入面板 */}
              {otherFields.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-gray-700 block mb-1">插入变量</label>
                  <div className="flex flex-wrap gap-1">
                    {otherFields.map(f => (
                      <Badge
                        key={f.id}
                        variant="outline"
                        className="cursor-pointer hover:bg-blue-100 text-xs"
                        onClick={() => insertVariable(f.name, 'user')}
                      >
                        {f.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* 测试按钮 */}
              <div className="pt-2 border-t border-blue-200">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs"
                  onClick={handleTestAI}
                  disabled={isTestingAI || !aiUserPrompt.trim()}
                >
                  <Play className="w-3 h-3 mr-1" />
                  {isTestingAI ? '测试中...' : '测试生成（第1行数据）'}
                </Button>
                {testResult && (
                  <div className={`mt-2 p-2 rounded text-xs ${testResult.startsWith('✅') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                    {testResult}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========== Python 代码执行配置 ========== */}
          {toolType === 'python' && (
            <div className="space-y-3 p-3 bg-yellow-50 rounded-lg border border-yellow-100">
              {/* 函数格式说明 */}
              <div className="p-2 bg-white rounded border border-yellow-200">
                <p className="text-[10px] text-gray-600 font-medium mb-1">📋 Python 函数格式</p>
                <p className="text-[10px] text-gray-500">
                  函数签名: <code className="bg-gray-100 px-1 rounded">def main(input: Dict) → Dict</code><br/>
                  • input: 包含所有输入变量的字典<br/>
                  • 返回值: 字典，会取 result 字段作为输出
                </p>
              </div>

              {/* Python 代码编辑器 */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-gray-700">Python 代码</label>
                  <div className="flex items-center gap-2">
                    {isPythonCodeValid ? (
                      <span className="flex items-center gap-1 text-[10px] text-green-600">
                        <CheckCircle2 className="w-3 h-3" />
                        格式正确
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[10px] text-red-500">
                        <AlertCircle className="w-3 h-3" />
                        {pythonCodeError}
                      </span>
                    )}
                    <span className="text-[10px] text-gray-400">
                      {pythonCode.split('\n').length} 行
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0"
                      onClick={() => setIsCodeEditorFullscreen(true)}
                      title="全屏编辑"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
                
                {/* 代码编辑器容器 - One Light 亮色主题 */}
                <div className="relative rounded-lg overflow-hidden border border-gray-200 bg-[#fafafa]">
                  {/* 行号 */}
                  <div className="absolute left-0 top-0 bottom-0 w-10 bg-[#f0f0f0] border-r border-gray-200 select-none pointer-events-none z-10">
                    <div className="py-3 text-right pr-2">
                      {pythonCode.split('\n').map((_, i) => (
                        <div key={i} className="text-[11px] leading-[1.5] text-[#9d9d9f] font-mono">
                          {i + 1}
                        </div>
                      ))}
                    </div>
                  </div>
                  
                  {/* 语法高亮层 */}
                  <div
                    ref={highlightRef}
                    className="absolute left-0 top-0 right-0 bottom-0 py-3 pl-12 pr-3 text-[12px] leading-[1.5] font-mono pointer-events-none overflow-hidden whitespace-pre-wrap break-words text-[#383a42]"
                    style={{ 
                      fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, monospace',
                    }}
                    dangerouslySetInnerHTML={{ __html: highlightPythonCode(pythonCode) + '\n' }}
                  />
                  
                  {/* 代码输入区（透明） */}
                  <textarea
                    ref={codeEditorRef}
                    value={pythonCode}
                    onChange={handleCodeChange}
                    onScroll={syncScroll}
                    onKeyDown={(e) => {
                      // 自动补全导航
                      if (showAutocomplete) {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setSelectedAutocompleteIndex(prev => 
                            prev < autocompleteItems.length - 1 ? prev + 1 : 0
                          );
                          return;
                        }
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setSelectedAutocompleteIndex(prev => 
                            prev > 0 ? prev - 1 : autocompleteItems.length - 1
                          );
                          return;
                        }
                        if (e.key === 'Enter' || e.key === 'Tab') {
                          e.preventDefault();
                          insertAutocomplete(autocompleteItems[selectedAutocompleteIndex]);
                          return;
                        }
                        if (e.key === 'Escape') {
                          setShowAutocomplete(false);
                          return;
                        }
                      }
                      
                      // Tab 键插入空格
                      if (e.key === 'Tab' && !showAutocomplete) {
                        e.preventDefault();
                        const start = e.currentTarget.selectionStart;
                        const end = e.currentTarget.selectionEnd;
                        const newValue = pythonCode.substring(0, start) + '    ' + pythonCode.substring(end);
                        setPythonCode(newValue);
                        setTimeout(() => {
                          if (codeEditorRef.current) {
                            codeEditorRef.current.selectionStart = codeEditorRef.current.selectionEnd = start + 4;
                          }
                        }, 0);
                      }
                    }}
                    onBlur={() => setTimeout(() => setShowAutocomplete(false), 150)}
                    className="relative w-full min-h-[240px] py-3 pl-12 pr-3 text-[12px] leading-[1.5] bg-transparent text-transparent font-mono resize-none focus:outline-none focus:ring-0 border-0 z-20"
                    style={{ 
                      fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, monospace',
                      caretColor: '#383a42',
                      tabSize: 4,
                    }}
                    spellCheck={false}
                  />
                  
                  {/* 自动补全菜单 */}
                  {showAutocomplete && autocompleteItems.length > 0 && (
                    <div 
                      className="absolute z-30 bg-white border border-gray-200 rounded shadow-lg py-1 min-w-[120px]"
                      style={{ top: autocompletePosition.top, left: autocompletePosition.left }}
                    >
                      {autocompleteItems.map((item, idx) => (
                        <div
                          key={item}
                          className={`px-3 py-1 text-xs font-mono cursor-pointer ${
                            idx === selectedAutocompleteIndex 
                              ? 'bg-[#4078f2] text-white' 
                              : 'text-[#383a42] hover:bg-[#f0f0f0]'
                          }`}
                          onClick={() => insertAutocomplete(item)}
                        >
                          <span className={idx === selectedAutocompleteIndex ? 'text-white' : 'text-[#0184bc]'}>{item}</span>
                          <span className={idx === selectedAutocompleteIndex ? 'text-white/70 ml-2' : 'text-[#a0a1a7] ml-2'}>变量</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                
                {/* 快捷键提示 */}
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-[10px] text-gray-400">
                    <kbd className="px-1 py-0.5 bg-gray-100 rounded text-gray-600">Tab</kbd> 缩进
                  </span>
                  <span className="text-[10px] text-gray-400">
                    输入 <code className="bg-gray-100 px-1 rounded">input.get("</code> 触发变量补全
                  </span>
                </div>
              </div>

              {/* 输入变量配置 */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-gray-700">输入变量映射</label>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={() => setPythonInputVars([...pythonInputVars, { name: '', fieldId: '' }])}
                  >
                    <Plus className="w-3 h-3 mr-1" />
                    添加变量
                  </Button>
                </div>
                
                {pythonInputVars.length === 0 ? (
                  <p className="text-[10px] text-gray-500 p-2 bg-white rounded border border-dashed border-yellow-200">
                    暂无输入变量，点击"添加变量"来映射其他字段
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pythonInputVars.map((v, idx) => (
                      <div key={idx} className="flex items-center gap-2 p-2 bg-white rounded border border-yellow-200">
                        <Input
                          value={v.name}
                          onChange={(e) => {
                            const newVars = [...pythonInputVars];
                            newVars[idx].name = e.target.value;
                            setPythonInputVars(newVars);
                          }}
                          placeholder="变量名"
                          className="h-7 text-xs flex-1 font-mono"
                        />
                        <span className="text-gray-400 text-xs">←</span>
                        <select
                          value={v.fieldId}
                          onChange={(e) => {
                            const newVars = [...pythonInputVars];
                            newVars[idx].fieldId = e.target.value;
                            setPythonInputVars(newVars);
                          }}
                          className="h-7 text-xs flex-1 rounded border border-gray-200 px-2"
                        >
                          <option value="">选择字段</option>
                          {otherFields.map(f => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-gray-400 hover:text-red-500"
                          onClick={() => {
                            const newVars = pythonInputVars.filter((_, i) => i !== idx);
                            setPythonInputVars(newVars);
                          }}
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[10px] text-gray-500 mt-1">
                  示例: 变量名 "text" 映射到 "描述" 字段 → 代码中使用 input.get("text")
                </p>
              </div>

              {/* 超时设置 */}
              <div>
                <label className="text-xs font-medium text-gray-700 block mb-1">超时时间 (秒)</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={pythonTimeout}
                    onChange={(e) => setPythonTimeout(Number(e.target.value))}
                    min={5}
                    max={300}
                    className="h-8 text-xs bg-white w-24"
                  />
                  <span className="text-[10px] text-gray-400">调用 API 建议设置 60-120 秒</span>
                </div>
              </div>

              {/* 测试执行 */}
              <div className="pt-2 border-t border-yellow-200">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs"
                  onClick={handleTestPython}
                  disabled={isTestingPython || !isPythonCodeValid}
                >
                  <Play className="w-3 h-3 mr-1" />
                  {isTestingPython ? '执行中...' : '测试执行（第1行数据）'}
                </Button>
                {pythonTestResult && (
                  <div className={`mt-2 p-2 rounded text-xs break-all ${pythonTestResult.startsWith('✅') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                    {pythonTestResult}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 底部操作区 */}
      <div className="border-t p-4 space-y-3">
        <div className="space-y-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-xs h-8"
            onClick={() => onDuplicate(fieldId)}
          >
            <Copy className="w-3 h-3 mr-2" />
            复制新增
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-destructive hover:text-destructive text-xs h-8"
            onClick={handleDelete}
          >
            <Trash2 className="w-3 h-3 mr-2" />
            删除字段
          </Button>
        </div>
        <div className="flex justify-end">
          <Button
            onClick={handleSave}
            disabled={isSaving || saveSuccess || !hasChanges}
            className="h-8 text-xs w-24"
          >
            {isSaving ? '保存中...' : saveSuccess ? <Check className="w-4 h-4" /> : '保存更改'}
          </Button>
        </div>
      </div>

      {/* 全屏代码编辑器弹窗 - 使用 Portal 渲染到 body */}
      {isCodeEditorFullscreen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-6">
          <div className="w-full h-full max-w-6xl bg-white rounded-xl flex flex-col overflow-hidden shadow-2xl">
            {/* 标题栏 - One Light 风格 */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#f0f0f0] border-b border-gray-200">
              <div className="flex items-center gap-3">
                <span className="text-sm text-[#383a42] font-medium">Python 代码编辑器</span>
                <span className="text-xs text-[#a0a1a7]">{field?.name}</span>
                {isPythonCodeValid ? (
                  <span className="flex items-center gap-1 text-xs text-[#50a14f]">
                    <CheckCircle2 className="w-3 h-3" />
                    格式正确
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs text-[#e45649]">
                    <AlertCircle className="w-3 h-3" />
                    {pythonCodeError}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#a0a1a7]">{pythonCode.split('\n').length} 行</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 text-[#696c77] hover:text-[#383a42] hover:bg-gray-200"
                  onClick={() => setIsCodeEditorFullscreen(false)}
                >
                  <Minimize2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
            
            {/* 编辑器主体 */}
            <div className="flex-1 flex overflow-hidden bg-[#fafafa]">
              {/* 行号 */}
              <div className="w-14 bg-[#f0f0f0] border-r border-gray-200 select-none overflow-hidden">
                <div className="py-4 text-right pr-3">
                  {pythonCode.split('\n').map((_, i) => (
                    <div key={i} className="text-[13px] leading-[1.6] text-[#9d9d9f] font-mono">
                      {i + 1}
                    </div>
                  ))}
                </div>
              </div>
              
              {/* 代码区域 */}
              <div className="flex-1 relative overflow-hidden">
                {/* 语法高亮层 */}
                <div
                  ref={fullscreenHighlightRef}
                  className="absolute inset-0 py-4 pl-4 pr-4 text-[13px] leading-[1.6] font-mono pointer-events-none overflow-hidden whitespace-pre-wrap break-words text-[#383a42]"
                  style={{ 
                    fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, monospace',
                  }}
                  dangerouslySetInnerHTML={{ __html: highlightPythonCode(pythonCode) + '\n' }}
                />
                
                {/* 代码输入区 */}
                <textarea
                  ref={fullscreenCodeEditorRef}
                  value={pythonCode}
                  onChange={handleCodeChange}
                  onScroll={syncFullscreenScroll}
                  onKeyDown={(e) => {
                    if (showAutocomplete) {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setSelectedAutocompleteIndex(prev => 
                          prev < autocompleteItems.length - 1 ? prev + 1 : 0
                        );
                        return;
                      }
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setSelectedAutocompleteIndex(prev => 
                          prev > 0 ? prev - 1 : autocompleteItems.length - 1
                        );
                        return;
                      }
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        insertAutocomplete(autocompleteItems[selectedAutocompleteIndex]);
                        return;
                      }
                      if (e.key === 'Escape') {
                        setShowAutocomplete(false);
                        return;
                      }
                    }
                    
                    if (e.key === 'Tab' && !showAutocomplete) {
                      e.preventDefault();
                      const textarea = e.currentTarget;
                      const start = textarea.selectionStart;
                      const end = textarea.selectionEnd;
                      const newValue = pythonCode.substring(0, start) + '    ' + pythonCode.substring(end);
                      setPythonCode(newValue);
                      setTimeout(() => {
                        if (textarea) {
                          textarea.selectionStart = textarea.selectionEnd = start + 4;
                        }
                      }, 0);
                    }
                    
                    if (e.key === 'Escape' && !showAutocomplete) {
                      setIsCodeEditorFullscreen(false);
                    }
                  }}
                  onBlur={() => setTimeout(() => setShowAutocomplete(false), 150)}
                  className="absolute inset-0 w-full h-full py-4 pl-4 pr-4 text-[13px] leading-[1.6] bg-transparent text-transparent font-mono resize-none focus:outline-none focus:ring-0 border-0 overflow-auto"
                  style={{ 
                    fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, monospace',
                    caretColor: '#383a42',
                    tabSize: 4,
                  }}
                  spellCheck={false}
                  autoFocus
                />
                
                {/* 自动补全菜单 */}
                {showAutocomplete && autocompleteItems.length > 0 && (
                  <div 
                    className="absolute z-30 bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-[150px]"
                    style={{ top: autocompletePosition.top + 16, left: autocompletePosition.left }}
                  >
                    {autocompleteItems.map((item, idx) => (
                      <div
                        key={item}
                        className={`px-3 py-1.5 text-sm font-mono cursor-pointer ${
                          idx === selectedAutocompleteIndex 
                            ? 'bg-[#4078f2] text-white' 
                            : 'text-[#383a42] hover:bg-[#f0f0f0]'
                        }`}
                        onClick={() => insertAutocomplete(item)}
                      >
                        <span className={idx === selectedAutocompleteIndex ? 'text-white' : 'text-[#0184bc]'}>{item}</span>
                        <span className={idx === selectedAutocompleteIndex ? 'text-white/70 ml-2' : 'text-[#a0a1a7] ml-2'}>变量</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              
              {/* 已配置变量面板 */}
              <div className="w-52 bg-[#f0f0f0] border-l border-gray-200 p-4 overflow-auto">
                <p className="text-xs font-medium text-[#383a42] mb-3">已配置变量</p>
                {pythonInputVars.length === 0 ? (
                  <p className="text-xs text-[#a0a1a7]">暂无变量</p>
                ) : (
                  <div className="space-y-2">
                    {pythonInputVars.map((v, idx) => (
                      <div key={idx} className="text-xs bg-white rounded px-2 py-1.5 border border-gray-200">
                        <span className="text-[#0184bc] font-mono font-medium">{v.name || '(未命名)'}</span>
                        <span className="text-[#a0a1a7] ml-1">←</span>
                        <span className="text-[#383a42] ml-1">
                          {otherFields.find(f => f.id === v.fieldId)?.name || '(未选择)'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-4 p-2 bg-white rounded border border-gray-200">
                  <p className="text-[10px] text-[#a0a1a7]">
                    提示: 输入 <code className="bg-[#f0f0f0] px-1 rounded text-[#a626a4]">input.get("</code> 触发补全
                  </p>
                </div>
              </div>
            </div>
            
            {/* 底部状态栏 */}
            <div className="flex items-center justify-between px-4 py-1.5 bg-[#4078f2] text-white text-xs">
              <div className="flex items-center gap-4">
                <span>Python</span>
                <span>UTF-8</span>
              </div>
              <div className="flex items-center gap-4">
                <span>
                  <kbd className="px-1.5 py-0.5 bg-white/20 rounded text-[10px]">Tab</kbd> 缩进
                </span>
                <span>
                  <kbd className="px-1.5 py-0.5 bg-white/20 rounded text-[10px]">Esc</kbd> 关闭
                </span>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
