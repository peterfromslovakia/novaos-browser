import Anthropic from '@anthropic-ai/sdk';

let _client: Anthropic | null = null;

async function getClient(): Promise<Anthropic> {
  if (_client) return _client;
  const nova = (window as any).nova;
  const key = (await nova?.settings?.getApiKey?.()) || process.env.ANTHROPIC_API_KEY || '';
  _client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
  return _client;
}

async function getModel(): Promise<string> {
  const nova = (window as any).nova;
  return (await nova?.settings?.get?.('aiModel')) || 'claude-sonnet-4-5';
}

// Invalidate client when key changes so next call re-reads from safeStorage
export function invalidateApiKey() { _client = null; }

export interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface StreamCallback {
  onToken: (token: string) => void;
  onDone: (fullText: string) => void;
  onError: (error: Error) => void;
}

export async function askClaude(
  messages: ClaudeMessage[],
  systemPrompt: string = '',
  stream: StreamCallback
): Promise<void> {
  try {
    const [client, model] = await Promise.all([getClient(), getModel()]);
    const response = await client.messages.stream({
      model,
      max_tokens: 2048,
      system: systemPrompt,
      messages: messages.map(m => ({
        role: m.role,
        content: m.content,
      })),
    });

    let fullText = '';
    for await (const chunk of response) {
      if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
        const token = chunk.delta.text;
        fullText += token;
        stream.onToken(token);
      }
    }
    stream.onDone(fullText);
  } catch (error) {
    stream.onError(error instanceof Error ? error : new Error(String(error)));
  }
}

export async function summarizePage(url: string, title: string): Promise<string> {
  const [client, model] = await Promise.all([getClient(), getModel()]);
  const response = await client.messages.create({
    model,
    max_tokens: 512,
    messages: [{
      role: 'user',
      content: `Stručne zhrň obsah stránky "${title}" (${url}) v 3-4 vetách po slovensky. Ak nevieš obsah, odpovedz na základe URL a názvu.`
    }]
  });
  return response.content[0].type === 'text' ? response.content[0].text : '';
}
