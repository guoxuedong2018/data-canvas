import { describe, expect, it } from 'vitest';
import { scanUiQuality } from '../../scripts/gates/ui-quality.mjs';

describe('ui-quality AST gate', () => {
  it('flags Enter key handlers on text inputs without IME composition guard and passes protected ones', () => {
    const bad = `
      export function ChatBox() {
        const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter') submit();
        };
        return <Input onKeyDown={handleKey} />;
      }
    `;
    expect(scanUiQuality('src/components/ChatBox.tsx', bad)).toEqual([{ rule: 'ime-unprotected-enter', line: 6 }]);

    const good = `
      export function ChatBox() {
        const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') submit();
        };
        return <Input onKeyDown={handleKey} />;
      }
    `;
    expect(scanUiQuality('src/components/ChatBox.tsx', good)).toEqual([]);
  });

  it('does not false-positive on keyboard activation for non-input elements like role=button divs', () => {
    const card = `
      export function RowCard({ onOpen }: { onOpen: () => void }) {
        return <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}>Open</div>;
      }
    `;
    expect(scanUiQuality('src/components/RowCard.tsx', card)).toEqual([]);
  });

  it('flags icon-only buttons missing aria-label unless labeled or spread-forwarded', () => {
    const bad = `
      export function Toolbar() {
        return (
          <div>
            <Button size="icon"><Trash2 /></Button>
            <button type="button"><X /></button>
          </div>
        );
      }
    `;
    const hits = scanUiQuality('src/components/Toolbar.tsx', bad);
    expect(hits.map((h) => h.rule)).toEqual(['icon-button-missing-label', 'icon-button-missing-label']);

    const good = `
      export function Toolbar(props: Record<string, unknown>) {
        return (
          <div>
            <Button size="icon" aria-label="删除字段"><Trash2 /></Button>
            <Button size="icon"><Trash2 /><span className="sr-only">删除</span></Button>
            <Button size="icon" {...props}><Trash2 /></Button>
          </div>
        );
      }
    `;
    expect(scanUiQuality('src/components/Toolbar.tsx', good)).toEqual([]);
  });

  it('flags Radix SelectItem empty value, native blocking dialogs, and workbench transition-all', () => {
    const code = `
      export function BadPanel() {
        const remove = () => {
          if (window.confirm('确定删除？')) alert('已删除');
        };
        return (
          <div className="p-4 transition-all">
            <SelectItem value="">全部</SelectItem>
            <Button onClick={remove}>删除</Button>
          </div>
        );
      }
    `;
    const rules = scanUiQuality('src/components/BadPanel.tsx', code).map((h) => h.rule);
    expect(rules).toContain('window-blocking-dialog');
    expect(rules).toContain('transition-all');
    expect(rules).toContain('radix-select-empty-value');
  });

  it('honors UI-SPEC-EXEMPT comments and skips marketing landing files for transition-all', () => {
    const exempted = `
      export function Exempted() {
        return (
          // UI-SPEC-EXEMPT: transition-all -- canvas zoom container intentionally interpolates bounds
          <div className="transition-all">
            {/* UI-SPEC-EXEMPT: icon-button-missing-label -- hidden proxy trigger */}
            <Button size="icon"><Plus /></Button>
          </div>
        );
      }
    `;
    expect(scanUiQuality('src/components/Exempted.tsx', exempted)).toEqual([]);

    const landing = `export const Hero = () => <div className="transition-all">Hero</div>;`;
    expect(scanUiQuality('src/components/landing/Hero.tsx', landing)).toEqual([]);
  });
});
