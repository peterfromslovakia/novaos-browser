import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || '',
  dangerouslyAllowBrowser: true,
});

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
    const response = await client.messages.stream({
      model: 'claude-sonnet-5-5',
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
  const response = await client.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 512,
    messages: [{
      role: 'user',
      content: `Stručne zhrň obsah stránky "${title}" (${url}) v 3-4 vetách po slovensky. Ak nevieš obsah, odpovedz na základe URL a názvu.`
    }]
  });
  return response.content[0].type === 'text' ? response.content[0].text : '';
}
