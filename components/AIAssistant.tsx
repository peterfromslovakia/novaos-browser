import React, { useState, useRef, useEffect } from 'react';
import { ICONS } from '../constants';
import { askClaude, ClaudeMessage } from '../services/claudeService';
import { runAgent } from '../agents/agentOrchestrator';
import { useT } from '../LanguageContext';

interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  isStreaming?: boolean;
}

const SYSTEM_PROMPT = `Si NovaOS Browser AI Assistant, poháňaný Claude claude-sonnet-5-5.
Pomáhaš používateľom pri prehliadaní internetu: sumarizuješ stránky, odpovedáš na otázky,
pomáhaš s výskumom, vysvetľuješ privacy riziká. Odpovedaj po slovensky, buď stručný a konkrétny.`;

const AIAssistant: React.FC = () => {
  const T = useT();
  const [messages, setMessages] = useState<AIChatMessage[]>(() => [
    { role: 'assistant', content: T.aiGreeting, timestamp: Date.now() }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const handleSummary = async (e: CustomEvent) => {
      const { url, title } = e.detail;
      const nova = (window as any).nova;

      // Respect aiPrivateMode — when on, AI must not see page content
      const privateMode = await nova?.settings?.get?.('aiPrivateMode');
      if (privateMode) {
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: '🔒 Súkromný režim AI je zapnutý — obsah stránky sa neodosiela poskytovateľovi AI.',
          timestamp: Date.now()
        }]);
        return;
      }

      setIsTyping(true);
      const result = await runAgent({
        role: 'page-analyst',
        prompt: `Zhrň stránku ${title}`,
        context: { url, title }
      });
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `**📄 Page Analysis: ${title}**\n\n${result.result}`,
        timestamp: Date.now()
      }]);
      setIsTyping(false);
    };

    window.addEventListener('nova_ai_summary', handleSummary as EventListener);
    return () => window.removeEventListener('nova_ai_summary', handleSummary as EventListener);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText, isTyping]);

  const handleSend = async () => {
    if (!input.trim() || isTyping) return;

    const userContent = input.trim();
    setInput('');

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const userMsg: AIChatMessage = { role: 'user', content: userContent, timestamp: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setIsTyping(true);
    setStreamingText('');

    // aiContextWindow: 'none' → no history; 'session'/'page' → include history
    const nova = (window as any).nova;
    const ctxWindow = await nova?.settings?.get?.('aiContextWindow') || 'session';
    const history: ClaudeMessage[] = ctxWindow === 'none'
      ? []
      : messages.filter(m => !m.isStreaming).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));
    const claudeMessages: ClaudeMessage[] = [...history, { role: 'user', content: userContent }];

    await askClaude(claudeMessages, SYSTEM_PROMPT, {
      onToken: (token) => {
        setStreamingText(prev => prev + token);
      },
      onDone: (text) => {
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: text,
          timestamp: Date.now()
        }]);
        setStreamingText('');
        setIsTyping(false);
      },
      onError: (error) => {
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: `❌ Chyba: ${error.message}. Skontroluj ANTHROPIC_API_KEY.`,
          timestamp: Date.now()
        }]);
        setStreamingText('');
        setIsTyping(false);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
  };

  return (
    <div className="flex flex-col h-full glass rounded-3xl overflow-hidden border border-white/40 shadow-2xl">
      {/* Header */}
      <div className="px-5 py-4 border-b border-black/5 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-blue-600 rounded-xl flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="white"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
          </div>
          <div>
            <h2 className="font-bold text-sm text-gray-800">Claude AI</h2>
            <p className="text-[10px] text-gray-400">claude-sonnet-5-5</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span>
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Live</span>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap
              ${msg.role === 'user'
                ? 'bg-blue-600 text-white rounded-tr-sm shadow-sm'
                : 'bg-white/70 text-gray-800 rounded-tl-sm border border-black/5 shadow-sm'}`}>
              {msg.content}
            </div>
          </div>
        ))}

        {streamingText && (
          <div className="flex justify-start">
            <div className="max-w-[88%] bg-white/70 rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-gray-800 border border-black/5 shadow-sm whitespace-pre-wrap">
              {streamingText}
              <span className="inline-block w-0.5 h-4 bg-blue-500 animate-pulse ml-0.5 align-middle" />
            </div>
          </div>
        )}

        {isTyping && !streamingText && (
          <div className="flex justify-start">
            <div className="bg-white/70 rounded-2xl rounded-tl-sm px-4 py-3 border border-black/5">
              <div className="flex gap-1 items-center">
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-3 bg-white/20 backdrop-blur-md flex-shrink-0">
        <div className="flex gap-2 items-end">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            placeholder={T.aiPlaceholder}
            className="flex-1 bg-white/80 border border-black/10 rounded-2xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-none min-h-[40px] max-h-[120px] leading-relaxed"
            rows={1}
            disabled={isTyping}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isTyping}
            className="w-9 h-9 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-40 transition-all flex items-center justify-center flex-shrink-0 mb-0.5"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>
            </svg>
          </button>
        </div>
        <p className="text-[10px] text-center mt-2 text-gray-400">Powered by Claude claude-sonnet-5-5 · NovaOS AI</p>
      </div>
    </div>
  );
};

export default AIAssistant;
