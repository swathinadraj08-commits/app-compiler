import { useState } from 'react';

export default function CodeBlock({ code, language = 'javascript', filename }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const download = () => {
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'code.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', gap: 8 }}>
        <button onClick={copy} style={{ background: '#2d3354', border: 'none', color: '#94a3b8', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
          {copied ? '✓ Copied' : '📋 Copy'}
        </button>
        {filename && (
          <button onClick={download} style={{ background: '#2d3354', border: 'none', color: '#94a3b8', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
            ⬇ Download
          </button>
        )}
      </div>
      <pre className="json-block" style={{ paddingTop: 50 }}>{code}</pre>
    </div>
  );
}
