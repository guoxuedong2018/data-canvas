'use client';

import { AssigneeWidget } from '@/components/widgets/AssigneeWidget';
import { AttachmentWidget } from '@/components/widgets/AttachmentWidget';
import { AudioWidget } from '@/components/widgets/AudioWidget';
import { HtmlWidget } from '@/components/widgets/HtmlWidget';
import { IframeWidget } from '@/components/widgets/IframeWidget';
import { ImageGalleryWidget } from '@/components/widgets/ImageGalleryWidget';
import { ImageWidget } from '@/components/widgets/ImageWidget';
import { JsonWidget } from '@/components/widgets/JsonWidget';
import { MarkdownWidget } from '@/components/widgets/MarkdownWidget';
import { MultiSelectWidget } from '@/components/widgets/MultiSelectWidget';
import { NumberWidget } from '@/components/widgets/NumberWidget';
import { ReadonlyTextWidget } from '@/components/widgets/ReadonlyTextWidget';
import { SelectWidget } from '@/components/widgets/SelectWidget';
import { TextWidget } from '@/components/widgets/TextWidget';
import { UrlWidget } from '@/components/widgets/UrlWidget';
import { VideoWidget } from '@/components/widgets/VideoWidget';
import type { FieldType } from '@/types';
/**
 * Canvas / Review & Public Share widget registry keyed by canonical FieldType.
 * Imported only by CanvasView and the public share route so Review's heavy widgets
 * (Markdown/KaTeX, WaveSurfer Audio, CodeMirror JSON) never enter Build's first-load bundle.
 */
import type { ReactNode } from 'react';
import { normalizeFieldType } from './normalize';

export interface CanvasFieldDescriptor {
  id: string;
  name: string;
  type: string;
  componentType?: string;
}

export interface CanvasWidgetRenderProps {
  field: CanvasFieldDescriptor;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  widgetKey?: string;
  options?: string[];
  highlightsJson?: string;
  onHighlightsChange?: (highlightsJson: string) => void;
  audioAutoPlay?: boolean;
  onAutoPlayChange?: (autoPlay: boolean) => void;
  projectId?: string;
}

type CanvasWidgetRenderer = (props: CanvasWidgetRenderProps) => ReactNode;

export const CANVAS_WIDGET_REGISTRY: Record<FieldType, CanvasWidgetRenderer> = {
  image: ({ field, value, onChange }) => <ImageWidget fieldName={field.name} value={value} onChange={onChange} />,
  images: ({ field, value, onChange }) => (
    <ImageGalleryWidget fieldName={field.name} value={value} onChange={onChange} />
  ),
  video: ({ field, value, onChange }) => <VideoWidget fieldName={field.name} value={value} onChange={onChange} />,
  audio: ({ field, value, onChange, audioAutoPlay, onAutoPlayChange }) => (
    <AudioWidget
      fieldName={field.name}
      value={value}
      onChange={onChange}
      autoPlay={audioAutoPlay}
      onAutoPlayChange={onAutoPlayChange}
    />
  ),
  iframe: ({ field, value, onChange }) => <IframeWidget fieldName={field.name} value={value} onChange={onChange} />,
  html: ({ field, value, onChange, disabled }) => (
    <HtmlWidget fieldName={field.name} value={value} onChange={onChange} disabled={disabled} />
  ),
  attachment: ({ field, value, onChange, disabled, projectId }) => (
    <AttachmentWidget
      fieldName={field.name}
      value={value}
      onChange={onChange}
      multiple={true}
      disabled={disabled}
      projectId={projectId}
    />
  ),
  markdown: ({ field, value, onChange, disabled, widgetKey, highlightsJson, onHighlightsChange }) => (
    <MarkdownWidget
      key={widgetKey}
      fieldName={field.name}
      value={value}
      onChange={onChange}
      highlightsJson={highlightsJson}
      onHighlightsChange={onHighlightsChange}
      disabled={disabled}
    />
  ),
  json: ({ field, value, onChange, disabled }) => (
    <JsonWidget fieldName={field.name} value={value} onChange={onChange} disabled={disabled} />
  ),
  number: ({ field, value, onChange, disabled }) => (
    <NumberWidget fieldName={field.name} value={value} onChange={onChange} disabled={disabled} />
  ),
  'single-select': ({ field, value, onChange, options, disabled }) => (
    <SelectWidget
      fieldName={field.name}
      value={value}
      onChange={onChange}
      options={options ?? []}
      disabled={disabled}
    />
  ),
  'multi-select': ({ field, value, onChange, options, disabled }) => (
    <MultiSelectWidget
      fieldName={field.name}
      value={value}
      onChange={onChange}
      options={options ?? []}
      disabled={disabled}
    />
  ),
  assignee: ({ field, value, onChange, disabled }) => (
    <AssigneeWidget fieldName={field.name} value={value} onChange={onChange} disabled={disabled} />
  ),
  url: ({ field, value, onChange, disabled }) => (
    <UrlWidget fieldName={field.name} value={value} onChange={onChange} disabled={disabled} />
  ),
  text: ({ field, value, onChange, disabled, readOnly, widgetKey }) => {
    const isTextarea = readOnly ? field.componentType !== 'input' : true;
    return (
      <TextWidget
        key={widgetKey}
        fieldName={field.name}
        value={value}
        onChange={onChange}
        isTextarea={isTextarea}
        disabled={disabled}
      />
    );
  },
  button: ({ field, value, onChange, disabled, readOnly }) =>
    readOnly ? (
      <TextWidget fieldName={field.name} value={value} onChange={onChange} isTextarea disabled={disabled} />
    ) : (
      <ReadonlyTextWidget fieldName={field.name} value={value} />
    ),
};

export function renderCanvasFieldWidget(props: CanvasWidgetRenderProps): ReactNode {
  const canonicalType = normalizeFieldType(props.field.type);
  return CANVAS_WIDGET_REGISTRY[canonicalType](props);
}
