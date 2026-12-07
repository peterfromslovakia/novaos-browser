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

export type AgentRole = 'page-analyst' | 'research' | 'privacy' | 'autocomplete';

export interface AgentTask {
  role: AgentRole;
  prompt: string;
  context?: Record<string, string>;
}

export interface AgentResult {
  role: AgentRole;
  result: string;
  tokensUsed: number;
}

const AGENT_SYSTEM_PROMPTS: Record<AgentRole, string> = {
  'page-analyst': `Si Page Analyst Agent pre NovaOS Browser. Analyzuješ obsah webových stránok.
    Extrahuj kľúčové informácie, sumarizuj obsah, identifikuj hlavné témy.
    Odpovedaj stručne a presne po slovensky.`,

  'research': `Si Research Agent pre NovaOS Browser. Pomáhaš používateľom s výskumom na internete.
    Analyzuješ otázky, navrhuješ search queries, sumarizuješ nájdené informácie.
    Odpovedaj po slovensky, buď konkrétny a faktický.`,

  'privacy': `Si Privacy Inspector Agent. Analyzuješ bezpečnosť a súkromie webových stránok.
    Identifikuješ trackery, nebezpečné scripty, cookie praktiky, fingerprinting pokusy.
    Hodnoť na škále 1-10, kde 10 je najlepšie súkromie. Odpovedaj po slovensky.`,

  'autocomplete': `Si AutoComplete Agent pre URL bar browsera.
    Navrhuješ relevantné URL adresy a search queries na základe čiastočného vstupu.
    Vráť max 5 návrhov vo formáte JSON array. Odpovedaj len JSON, bez markdown.`,
};

export async function runAgent(task: AgentTask): Promise<AgentResult> {
  const systemPrompt = AGENT_SYSTEM_PROMPTS[task.role];

  let userPrompt = task.prompt;
  if (task.context) {
    const contextStr = Object.entries(task.context)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
    userPrompt = `Kontext:\n${contextStr}\n\nÚloha: ${task.prompt}`;
  }

  const [client, model] = await Promise.all([getClient(), getModel()]);
  const response = await client.messages.create({
    model,
    max_tokens: 1024,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const result = response.content[0].type === 'text' ? response.content[0].text : '';

  return {
    role: task.role,
    result,
    tokensUsed: response.usage.input_tokens + response.usage.output_tokens,
  };
}

export async function runMultiAgent(tasks: AgentTask[]): Promise<AgentResult[]> {
  return Promise.all(tasks.map(task => runAgent(task)));
}
