'use client';

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from '@headlessui/react';
import {
  Plug,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Terminal,
  Globe,
  Copy,
  Check,
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  Zap,
  Pencil,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import { MCPServerConfig, MCPServerStatus } from '@/lib/mcp/types';
import { MCPLogRecord } from '@/lib/db/schema';
import { MCPUsageStats } from '@/lib/mcp/logger';

const MCPSection = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'servers' | 'logs'>('servers');

  // Servers state
  const [servers, setServers] = useState<MCPServerConfig[]>([]);
  const [statuses, setStatuses] = useState<Record<string, MCPServerStatus>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<MCPServerConfig | null>(
    null,
  );
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  // Form state
  const [selectedPreset, setSelectedPreset] = useState<
    | 'custom'
    | 'firecrawl'
    | 'firecrawl_sse'
    | 'crawl4ai_sse'
    | 'crawl4ai_stdio'
    | 'presenton'
  >('custom');
  const [formName, setFormName] = useState('');
  const [formTransport, setFormTransport] = useState<'stdio' | 'sse'>('stdio');
  const [formCommand, setFormCommand] = useState('');
  const [formArgs, setFormArgs] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formApiKey, setFormApiKey] = useState('');
  const [formFirecrawlApiUrl, setFormFirecrawlApiUrl] = useState('');
  const [formCrawl4aiToken, setFormCrawl4aiToken] = useState('');
  const [formEnv, setFormEnv] = useState('');
  const [formAutoApprove, setFormAutoApprove] = useState(true);

  // Logs and Stats state
  const [logs, setLogs] = useState<MCPLogRecord[]>([]);
  const [stats, setStats] = useState<MCPUsageStats | null>(null);
  const [totalLogs, setTotalLogs] = useState(0);
  const [isLogsLoading, setIsLogsLoading] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null);

  // Log filters
  const [directionFilter, setDirectionFilter] = useState<
    'all' | 'inbound' | 'outbound'
  >('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'error'>(
    'all',
  );
  const [searchQuery, setSearchQuery] = useState('');

  const loadServers = async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/mcp/servers');
      if (res.ok) {
        const data = await res.json();
        setServers(data.servers || []);
        const statusMap: Record<string, MCPServerStatus> = {};
        for (const st of data.statuses || []) {
          statusMap[st.serverId] = st;
        }
        setStatuses(statusMap);
      }
    } catch (err: any) {
      console.error('Error loading MCP servers:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadLogs = async () => {
    try {
      setIsLogsLoading(true);
      const params = new URLSearchParams();
      if (directionFilter !== 'all') params.set('direction', directionFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      params.set('limit', '60');

      const res = await fetch(`/api/mcp/logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setStats(data.stats || null);
        setTotalLogs(data.total || 0);
      }
    } catch (err: any) {
      console.error('Error loading MCP logs:', err);
    } finally {
      setIsLogsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'servers') {
      loadServers();
    } else {
      loadLogs();
    }
  }, [activeTab, directionFilter, statusFilter]);

  const handleClearLogs = async () => {
    if (
      !window.confirm(
        t('mcp.clearLogsConfirm') ||
          'Are you sure you want to clear all MCP activity logs?',
      )
    ) {
      return;
    }
    try {
      const res = await fetch('/api/mcp/logs', { method: 'DELETE' });
      if (res.ok) {
        toast.success(t('mcp.logsCleared') || 'Activity logs cleared');
        loadLogs();
      } else {
        toast.error('Failed to clear logs');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to clear logs');
    }
  };

  const isScraperServer = (name: string) => {
    const lower = (name || '').toLowerCase();
    return (
      lower.includes('firecrawl') ||
      lower.includes('crawl4ai') ||
      lower.includes('scraper') ||
      lower.includes('crawler')
    );
  };

  const applyPreset = (
    preset:
      | 'custom'
      | 'firecrawl'
      | 'firecrawl_sse'
      | 'crawl4ai_sse'
      | 'crawl4ai_stdio'
      | 'presenton',
  ) => {
    setSelectedPreset(preset);
    if (preset === 'firecrawl') {
      setFormName('Firecrawl');
      setFormTransport('stdio');
      setFormCommand('npx');
      setFormArgs('-y firecrawl-mcp');
      setFormUrl('');
    } else if (preset === 'firecrawl_sse') {
      setFormName('Firecrawl');
      setFormTransport('sse');
      setFormCommand('');
      setFormArgs('');
      setFormUrl('http://localhost:3002');
    } else if (preset === 'crawl4ai_sse') {
      setFormName('Crawl4AI');
      setFormTransport('sse');
      setFormCommand('');
      setFormArgs('');
      setFormUrl('http://localhost:11235');
    } else if (preset === 'crawl4ai_stdio') {
      setFormName('Crawl4AI');
      setFormTransport('stdio');
      setFormCommand('python3');
      setFormArgs('-m crawl4ai.mcp');
      setFormUrl('');
    } else if (preset === 'presenton') {
      setFormName('Presenton');
      setFormTransport('sse');
      setFormCommand('');
      setFormArgs('');
      setFormUrl('http://presenton/mcp');
    } else {
      setFormName('');
      setFormTransport('stdio');
      setFormCommand('');
      setFormArgs('');
      setFormUrl('');
    }
  };

  const openAddModal = (
    preset:
      | 'custom'
      | 'firecrawl'
      | 'firecrawl_sse'
      | 'crawl4ai_sse'
      | 'crawl4ai_stdio'
      | 'presenton' = 'custom',
  ) => {
    setEditingServer(null);
    applyPreset(preset);
    setFormApiKey('');
    setFormFirecrawlApiUrl('');
    setFormCrawl4aiToken('');
    setFormEnv('');
    setFormAutoApprove(true);
    setIsAddOpen(true);
  };

  const openPreset = (
    preset: 'firecrawl' | 'firecrawl_sse' | 'crawl4ai_sse' | 'presenton',
  ) => {
    openAddModal(preset);
  };

  const openEditModal = (server: MCPServerConfig) => {
    setEditingServer(server);
    setFormName(server.name || '');
    setFormTransport(server.transport);
    setFormCommand(server.command || '');
    setFormArgs((server.args || []).join(' '));
    setFormUrl(server.url || '');
    setFormAutoApprove(server.autoApprove ?? true);

    const lowerName = (server.name || '').toLowerCase();
    const lowerCommand = (server.command || '').toLowerCase();
    const lowerUrl = (server.url || '').toLowerCase();

    if (
      lowerName.includes('firecrawl') ||
      lowerCommand.includes('firecrawl') ||
      lowerUrl.includes(':3002')
    ) {
      setSelectedPreset(
        server.transport === 'sse' ? 'firecrawl_sse' : 'firecrawl',
      );
    } else if (
      lowerName.includes('crawl4ai') ||
      lowerCommand.includes('crawl4ai') ||
      lowerUrl.includes(':11235')
    ) {
      setSelectedPreset(
        server.transport === 'sse' ? 'crawl4ai_sse' : 'crawl4ai_stdio',
      );
    } else if (
      lowerName.includes('presenton') ||
      lowerUrl.includes('presenton')
    ) {
      setSelectedPreset('presenton');
    } else {
      setSelectedPreset('custom');
    }

    let apiKey = '';
    let firecrawlUrl = '';
    let crawlToken = '';
    const otherEnvLines: string[] = [];

    if (server.env && typeof server.env === 'object') {
      for (const [key, value] of Object.entries(server.env)) {
        if (key === 'FIRECRAWL_API_KEY') {
          apiKey = String(value);
        } else if (key === 'FIRECRAWL_API_URL') {
          firecrawlUrl = String(value);
        } else if (key === 'CRAWL4AI_API_TOKEN' || key === 'API_TOKEN') {
          crawlToken = String(value);
        } else {
          otherEnvLines.push(`${key}=${value}`);
        }
      }
    }

    setFormApiKey(apiKey);
    setFormFirecrawlApiUrl(firecrawlUrl);
    setFormCrawl4aiToken(crawlToken);
    setFormEnv(otherEnvLines.join('\n'));
    setIsAddOpen(true);
  };

  const closeModal = () => {
    setIsAddOpen(false);
    setEditingServer(null);
    applyPreset('custom');
    setFormApiKey('');
    setFormFirecrawlApiUrl('');
    setFormCrawl4aiToken('');
    setFormEnv('');
  };

  const handleSubmitServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast.error(t('mcp.nameRequired') || 'Server name is required');
      return;
    }

    if (formTransport === 'sse' && !formUrl.trim()) {
      toast.error(t('mcp.urlRequired') || 'Server URL is required');
      return;
    }

    if (formTransport === 'stdio' && !formCommand.trim()) {
      toast.error(t('mcp.commandRequired') || 'Executable command is required');
      return;
    }

    const parsedEnv: Record<string, string> = {};
    if (formEnv.trim()) {
      const lines = formEnv.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const k = trimmed.substring(0, eqIdx).trim();
          const v = trimmed.substring(eqIdx + 1).trim();
          if (k) parsedEnv[k] = v;
        }
      }
    }

    if (formApiKey.trim()) {
      parsedEnv['FIRECRAWL_API_KEY'] = formApiKey.trim();
    } else if (
      selectedPreset === 'firecrawl' ||
      selectedPreset === 'firecrawl_sse' ||
      formName.toLowerCase().includes('firecrawl')
    ) {
      delete parsedEnv['FIRECRAWL_API_KEY'];
    }

    if (formFirecrawlApiUrl.trim()) {
      parsedEnv['FIRECRAWL_API_URL'] = formFirecrawlApiUrl.trim();
    } else if (
      selectedPreset === 'firecrawl' ||
      selectedPreset === 'firecrawl_sse' ||
      formName.toLowerCase().includes('firecrawl')
    ) {
      delete parsedEnv['FIRECRAWL_API_URL'];
    }

    if (formCrawl4aiToken.trim()) {
      parsedEnv['CRAWL4AI_API_TOKEN'] = formCrawl4aiToken.trim();
    } else if (
      selectedPreset === 'crawl4ai_sse' ||
      selectedPreset === 'crawl4ai_stdio' ||
      formName.toLowerCase().includes('crawl4ai')
    ) {
      delete parsedEnv['CRAWL4AI_API_TOKEN'];
    }

    const isEdit = Boolean(editingServer);
    const payload: Partial<MCPServerConfig> = {
      name: formName.trim(),
      transport: formTransport,
      command: formTransport === 'stdio' ? formCommand.trim() : undefined,
      args:
        formTransport === 'stdio' ? formArgs.split(' ').filter(Boolean) : [],
      url: formTransport === 'sse' ? formUrl.trim() : undefined,
      env: parsedEnv,
      autoApprove: formAutoApprove,
      enabled: editingServer ? editingServer.enabled : true,
    };

    try {
      const endpoint = isEdit
        ? `/api/mcp/servers/${editingServer!.id}`
        : '/api/mcp/servers';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.server && isEdit) {
          setServers((prev) =>
            prev.map((s) => (s.id === data.server.id ? data.server : s)),
          );
        }
        toast.success(
          isEdit
            ? t('mcp.serverUpdated') || 'MCP server updated successfully'
            : t('mcp.serverAdded') || 'MCP server added successfully',
        );
        closeModal();
        loadServers();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(
          err.message ||
            (isEdit
              ? 'Failed to update MCP server'
              : 'Failed to add MCP server'),
        );
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          (isEdit ? 'Failed to update MCP server' : 'Failed to add MCP server'),
      );
    }
  };

  const handleDeleteServer = async (id: string) => {
    try {
      const res = await fetch(`/api/mcp/servers/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        toast.success(t('mcp.serverDeleted') || 'MCP server deleted');
        setServers(servers.filter((s) => s.id !== id));
      } else {
        toast.error('Failed to delete server');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete server');
    }
  };

  const handleToggleServer = async (server: MCPServerConfig) => {
    try {
      const willEnable = !server.enabled;
      const res = await fetch(`/api/mcp/servers/${server.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: willEnable }),
      });
      if (res.ok) {
        if (willEnable && isScraperServer(server.name)) {
          setServers(
            servers.map((s) => {
              if (s.id === server.id) return { ...s, enabled: true };
              if (isScraperServer(s.name)) return { ...s, enabled: false };
              return s;
            }),
          );
          toast.success(
            (
              t('mcp.activeScraperSwitched') ||
              '{name} set as the active scraper engine'
            ).replace('{name}', server.name),
          );
        } else {
          setServers(
            servers.map((s) =>
              s.id === server.id ? { ...s, enabled: willEnable } : s,
            ),
          );
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update server');
    }
  };

  const copyServerUrl = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const fullUrl = `${origin}/api/mcp`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedEndpoint(true);
    toast.success(
      t('mcp.endpointCopied') || 'MCP Server endpoint copied to clipboard',
    );
    setTimeout(() => setCopiedEndpoint(false), 2000);
  };

  return (
    <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
      {/* Banner */}
      <div className="rounded-2xl border border-sky-500/20 bg-gradient-to-r from-sky-500/10 via-sky-500/5 to-transparent p-4 sm:p-5 flex items-start gap-3.5">
        <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-500 shrink-0">
          <Plug className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              {t('settings.mcpBannerTitle') ||
                'Model Context Protocol (MCP) Ecosystem'}
            </h4>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider">
              MCP
            </span>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 leading-relaxed">
            {t('settings.mcpBannerDesc') ||
              'Connect external tools (filesystems, databases, GitHub, CLI commands) directly to the AI research agent, or expose Vane search as an MCP server for external clients.'}
          </p>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="flex items-center gap-2 border-b border-light-200 dark:border-[#2d251d] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('servers')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
            activeTab === 'servers'
              ? 'bg-[#b8864d] text-white shadow-sm'
              : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Plug size={14} />
          <span>{t('mcp.tabServers') || 'Servers & Tools'}</span>
          <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 dark:bg-white/10">
            {servers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
            activeTab === 'logs'
              ? 'bg-[#b8864d] text-white shadow-sm'
              : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Activity size={14} />
          <span>{t('mcp.tabLogs') || 'Activity Log & Usage'}</span>
          {stats && stats.totalCalls > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 dark:bg-white/10">
              {stats.totalCalls}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'servers' ? (
        <>
          {/* Vane MCP Server Info Card */}
          <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/40 dark:bg-[#181411] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-black dark:text-stone-200">
                {t('mcp.serverEndpointTitle') || 'Vane MCP Server Endpoint'}
              </span>
              <p className="text-[11px] text-black/50 dark:text-stone-400 mt-0.5">
                {t('mcp.serverEndpointDesc') ||
                  'Use this URL in Claude Desktop or Cursor to access Vane search.'}
              </p>
            </div>
            <button
              type="button"
              onClick={copyServerUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-200 dark:border-[#2d251d] bg-light-primary dark:bg-[#201a15] text-xs font-mono text-[#b8864d] hover:bg-[#b8864d]/10 transition"
            >
              {copiedEndpoint ? <Check size={13} /> : <Copy size={13} />}
              <span>/api/mcp</span>
            </button>
          </div>

          {/* MCP Preset Tool Integrations */}
          {(() => {
            const firecrawlConfigured = servers.find((s) =>
              s.name.toLowerCase().includes('firecrawl'),
            );
            const crawl4aiConfigured = servers.find((s) =>
              s.name.toLowerCase().includes('crawl4ai'),
            );
            const presentonConfigured = servers.find(
              (s) =>
                s.name.toLowerCase().includes('presenton') ||
                (s.url && s.url.includes('5001')) ||
                (s.url && s.url.includes('presenton')),
            );

            return (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-black dark:text-stone-200 flex items-center gap-2">
                      <Zap size={14} className="text-[#b8864d]" />
                      <span>
                        {t('mcp.scraperPresetsTitle') ||
                          'Tool Presets & Integrations'}
                      </span>
                    </h4>
                    <p className="text-[11px] text-black/50 dark:text-stone-400 mt-0.5">
                      {t('mcp.scraperPresetsDesc') ||
                        'Enable advanced web scraping and presentation generation tools as MCP connections.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {/* Firecrawl Preset Card */}
                  <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/30 dark:bg-[#181411] p-4 flex flex-col justify-between gap-3 hover:border-[#b8864d]/40 transition">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center font-bold text-xs">
                            🔥
                          </div>
                          <span className="text-xs font-semibold text-black dark:text-stone-100">
                            {t('mcp.firecrawlPresetTitle') ||
                              'Firecrawl (Cloud & Anti-Bot)'}
                          </span>
                        </div>
                        {firecrawlConfigured ? (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                              firecrawlConfigured.enabled
                                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                : 'bg-black/5 dark:bg-white/5 text-black/40 dark:text-stone-500'
                            }`}
                          >
                            {firecrawlConfigured.enabled
                              ? t('mcp.activeScraper') || 'Active'
                              : t('common.disabled') || 'Disabled'}
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400 font-mono">
                            stdio / npx
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-black/60 dark:text-stone-400 mt-2 leading-relaxed">
                        {t('mcp.firecrawlPresetDesc') ||
                          'Managed cloud scraper by Mendable. Clean Markdown, Cloudflare bypass, and recursive crawling.'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-light-200 dark:border-[#2d251d] flex items-center justify-between gap-2">
                      {firecrawlConfigured ? (
                        <div className="flex items-center gap-1.5 w-full">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleServer(firecrawlConfigured)
                            }
                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition ${
                              firecrawlConfigured.enabled
                                ? 'border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                                : 'border border-black/10 dark:border-white/10 text-black/60 dark:text-stone-400 bg-black/5 dark:bg-white/5 hover:bg-black/10'
                            }`}
                          >
                            {firecrawlConfigured.enabled
                              ? t('mcp.clickToDisable') ||
                                'Active (Click to Disable)'
                              : t('mcp.clickToEnable') || 'Click to Enable'}
                          </button>
                          <button
                            type="button"
                            title={t('mcp.editServer') || 'Edit Server'}
                            onClick={() => openEditModal(firecrawlConfigured)}
                            className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 text-black/50 dark:text-stone-400 hover:text-[#b8864d] hover:border-[#b8864d]/40 transition"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPreset('firecrawl')}
                          className="w-full py-1.5 px-3 rounded-lg text-xs font-medium bg-[#b8864d] hover:bg-[#a6743b] text-white transition shadow-sm inline-flex items-center justify-center gap-1.5"
                        >
                          <Plus size={13} />
                          <span>
                            {t('mcp.quickConnect') || 'Quick Connect'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Crawl4AI Preset Card */}
                  <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/30 dark:bg-[#181411] p-4 flex flex-col justify-between gap-3 hover:border-[#b8864d]/40 transition">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold text-xs">
                            ⚡
                          </div>
                          <span className="text-xs font-semibold text-black dark:text-stone-100">
                            {t('mcp.crawl4aiPresetTitle') ||
                              'Crawl4AI (Local / Self-Hosted)'}
                          </span>
                        </div>
                        {crawl4aiConfigured ? (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                              crawl4aiConfigured.enabled
                                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                : 'bg-black/5 dark:bg-white/5 text-black/40 dark:text-stone-500'
                            }`}
                          >
                            {crawl4aiConfigured.enabled
                              ? t('mcp.activeScraper') || 'Active'
                              : t('common.disabled') || 'Disabled'}
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 font-mono">
                            SSE / Docker
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-black/60 dark:text-stone-400 mt-2 leading-relaxed">
                        {t('mcp.crawl4aiPresetDesc') ||
                          'High-speed open-source crawler with BM25 noise reduction and zero API cost.'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-light-200 dark:border-[#2d251d] flex items-center justify-between gap-2">
                      {crawl4aiConfigured ? (
                        <div className="flex items-center gap-1.5 w-full">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleServer(crawl4aiConfigured)
                            }
                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition ${
                              crawl4aiConfigured.enabled
                                ? 'border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                                : 'border border-black/10 dark:border-white/10 text-black/60 dark:text-stone-400 bg-black/5 dark:bg-white/5 hover:bg-black/10'
                            }`}
                          >
                            {crawl4aiConfigured.enabled
                              ? t('mcp.clickToDisable') ||
                                'Active (Click to Disable)'
                              : t('mcp.clickToEnable') || 'Click to Enable'}
                          </button>
                          <button
                            type="button"
                            title={t('mcp.editServer') || 'Edit Server'}
                            onClick={() => openEditModal(crawl4aiConfigured)}
                            className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 text-black/50 dark:text-stone-400 hover:text-[#b8864d] hover:border-[#b8864d]/40 transition"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPreset('crawl4ai_sse')}
                          className="w-full py-1.5 px-3 rounded-lg text-xs font-medium bg-[#b8864d] hover:bg-[#a6743b] text-white transition shadow-sm inline-flex items-center justify-center gap-1.5"
                        >
                          <Plus size={13} />
                          <span>
                            {t('mcp.quickConnect') || 'Quick Connect'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Presenton Preset Card (BETA) */}
                  <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/30 dark:bg-[#181411] p-4 flex flex-col justify-between gap-3 hover:border-amber-500/40 transition">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-xs">
                            📊
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-black dark:text-stone-100">
                              {t('mcp.presentonPresetTitle') || 'Presenton'}
                            </span>
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider bg-amber-500/20 text-amber-600 dark:text-amber-400">
                              BETA
                            </span>
                          </div>
                        </div>
                        {presentonConfigured ? (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                              presentonConfigured.enabled
                                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                : 'bg-black/5 dark:bg-white/5 text-black/40 dark:text-stone-500'
                            }`}
                          >
                            {presentonConfigured.enabled
                              ? t('mcp.activeScraper') || 'Active'
                              : t('common.disabled') || 'Disabled'}
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-mono">
                            FastMCP / SSE
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-black/60 dark:text-stone-400 mt-2 leading-relaxed">
                        {t('mcp.presentonPresetDesc') ||
                          'Autonomous presentation generator. Researches web sources, creates 8-slide decks, and exports editable PowerPoint (.pptx).'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-light-200 dark:border-[#2d251d] flex items-center justify-between gap-2">
                      {presentonConfigured ? (
                        <div className="flex items-center gap-1.5 w-full">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleServer(presentonConfigured)
                            }
                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition ${
                              presentonConfigured.enabled
                                ? 'border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                                : 'border border-black/10 dark:border-white/10 text-black/60 dark:text-stone-400 bg-black/5 dark:bg-white/5 hover:bg-black/10'
                            }`}
                          >
                            {presentonConfigured.enabled
                              ? t('mcp.clickToDisable') ||
                                'Active (Click to Disable)'
                              : t('mcp.clickToEnable') || 'Click to Enable'}
                          </button>
                          <button
                            type="button"
                            title={t('mcp.editServer') || 'Edit Server'}
                            onClick={() => openEditModal(presentonConfigured)}
                            className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 text-black/50 dark:text-stone-400 hover:text-[#b8864d] hover:border-[#b8864d]/40 transition"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPreset('presenton')}
                          className="w-full py-1.5 px-3 rounded-lg text-xs font-medium bg-[#b8864d] hover:bg-[#a6743b] text-white transition shadow-sm inline-flex items-center justify-center gap-1.5"
                        >
                          <Plus size={13} />
                          <span>
                            {t('mcp.quickConnect') || 'Quick Connect'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Header & Add Button */}
          <div className="flex items-center justify-between pt-2">
            <div>
              <h3 className="text-sm font-semibold text-black dark:text-stone-100">
                {t('mcp.connectedServers') || 'Configured MCP Servers'}
              </h3>
              <p className="text-xs text-black/50 dark:text-stone-400">
                {t('mcp.connectedServersDesc') ||
                  'Manage external tool providers and transport connections.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddModal('custom')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#b8864d] hover:bg-[#a6743b] rounded-xl transition shadow-sm"
            >
              <Plus size={14} />
              <span>{t('mcp.addServer') || 'Add Server'}</span>
            </button>
          </div>

          {/* Servers List */}
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center text-black/40 dark:text-stone-500">
              <RefreshCw className="w-5 h-5 animate-spin mb-2" />
              <span className="text-xs">
                {t('common.loading') || 'Loading...'}
              </span>
            </div>
          ) : servers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-light-200 dark:border-[#2d251d] p-8 text-center">
              <div className="w-10 h-10 rounded-full bg-light-secondary dark:bg-[#201a15] flex items-center justify-center mx-auto mb-3 text-black/40 dark:text-stone-500">
                <Plug size={18} />
              </div>
              <p className="text-xs text-black/60 dark:text-stone-400 max-w-sm mx-auto">
                {t('mcp.noServers') ||
                  'No MCP servers configured yet. Add your first server to connect tools.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {servers.map((server) => {
                const status = statuses[server.id];
                return (
                  <div
                    key={server.id}
                    className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/30 dark:bg-[#181411] p-4 flex items-center justify-between gap-4 transition hover:border-[#b8864d]/40"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="p-2.5 rounded-xl bg-light-primary dark:bg-[#201a15] border border-light-200 dark:border-[#2d251d] text-black/70 dark:text-stone-300 shrink-0">
                        {server.transport === 'stdio' ? (
                          <Terminal size={16} />
                        ) : (
                          <Globe size={16} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs font-semibold text-black dark:text-stone-100 truncate">
                            {server.name}
                          </h4>
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-black/5 dark:bg-white/5 text-black/60 dark:text-stone-400 uppercase">
                            {server.transport}
                          </span>
                          {isScraperServer(server.name) && (
                            <span
                              className={`text-[10px] px-1.5 py-0.2 rounded font-medium flex items-center gap-1 ${
                                server.enabled
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              <Zap size={10} />
                              <span>
                                {server.enabled
                                  ? t('mcp.activeScraper') || 'Active Scraper'
                                  : t('mcp.scraperEngineBadge') ||
                                    'Scraper Engine'}
                              </span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-black/50 dark:text-stone-400 font-mono mt-0.5 truncate max-w-md">
                          {server.transport === 'stdio'
                            ? `${server.command} ${(server.args || []).join(' ')}`
                            : server.url}
                        </p>
                        <div className="flex items-center gap-3 mt-1.5">
                          {status?.status === 'connected' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                              <CheckCircle2 size={12} />
                              <span>
                                {status.toolsCount}{' '}
                                {t('mcp.toolsAvailable') || 'tools'}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                              <AlertCircle size={12} />
                              <span>
                                {status?.error ||
                                  t('mcp.disconnected') ||
                                  'Unavailable'}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleServer(server)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition ${
                          server.enabled
                            ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                            : 'border-black/10 dark:border-white/10 text-black/40 dark:text-stone-500 bg-black/5 dark:bg-white/5'
                        }`}
                      >
                        {server.enabled
                          ? t('common.enabled') || 'Active'
                          : t('common.disabled') || 'Disabled'}
                      </button>
                      <button
                        type="button"
                        title={t('mcp.editServer') || 'Edit Server'}
                        onClick={() => openEditModal(server)}
                        className="p-1.5 text-black/40 dark:text-stone-500 hover:text-[#b8864d] rounded-lg transition"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        title={t('common.delete') || 'Delete'}
                        onClick={() => handleDeleteServer(server.id)}
                        className="p-1.5 text-black/40 dark:text-stone-500 hover:text-red-500 rounded-lg transition"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ================= ACTIVITY LOGS & USAGE TAB ================= */
        <div className="space-y-6">
          {/* Aggregate Metrics Cards */}
          {stats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Total Calls */}
              <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/40 dark:bg-[#181411] p-3.5">
                <div className="flex items-center justify-between text-black/50 dark:text-stone-400 mb-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider">
                    {t('mcp.totalCalls') || 'Total Invocations'}
                  </span>
                  <Activity size={14} className="text-[#b8864d]" />
                </div>
                <div className="text-xl font-bold text-black dark:text-stone-100">
                  {stats.totalCalls}
                </div>
                <div className="text-[10px] text-black/40 dark:text-stone-500 mt-1">
                  ↓ {stats.inboundCalls}{' '}
                  {t('mcp.directionInbound') || 'Inbound'} • ↑{' '}
                  {stats.outboundCalls}{' '}
                  {t('mcp.directionOutbound') || 'Outbound'}
                </div>
              </div>

              {/* Success Rate */}
              <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/40 dark:bg-[#181411] p-3.5">
                <div className="flex items-center justify-between text-black/50 dark:text-stone-400 mb-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider">
                    {t('mcp.successRate') || 'Success Rate'}
                  </span>
                  <CheckCircle2 size={14} className="text-emerald-500" />
                </div>
                <div className="text-xl font-bold text-black dark:text-stone-100">
                  {stats.successRate}%
                </div>
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1">
                  {stats.successCount} {t('common.success') || 'OK'} /{' '}
                  {stats.errorCount} {t('common.error') || 'Errors'}
                </div>
              </div>

              {/* Avg Latency */}
              <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/40 dark:bg-[#181411] p-3.5">
                <div className="flex items-center justify-between text-black/50 dark:text-stone-400 mb-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider">
                    {t('mcp.avgLatency') || 'Average Latency'}
                  </span>
                  <Clock size={14} className="text-sky-500" />
                </div>
                <div className="text-xl font-bold text-black dark:text-stone-100">
                  {stats.avgDurationMs}{' '}
                  <span className="text-xs font-normal text-black/50 dark:text-stone-400">
                    ms
                  </span>
                </div>
                <div className="text-[10px] text-black/40 dark:text-stone-500 mt-1">
                  {t('mcp.durationLabel') || 'Duration per call'}
                </div>
              </div>

              {/* Top Caller & Tool */}
              <div className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/40 dark:bg-[#181411] p-3.5">
                <div className="flex items-center justify-between text-black/50 dark:text-stone-400 mb-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider">
                    {t('mcp.callerLabel') || 'Top Caller'}
                  </span>
                  <Users size={14} className="text-amber-500" />
                </div>
                <div className="text-sm font-semibold text-black dark:text-stone-100 truncate">
                  {stats.topCallers[0]?.name || 'N/A'}
                </div>
                <div className="text-[10px] text-black/50 dark:text-stone-400 mt-1 truncate">
                  Top tool:{' '}
                  <span className="font-mono text-[#b8864d]">
                    {stats.topTools[0]?.name || 'None'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Filters & Actions Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {/* Direction Filter */}
              <select
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#181411] text-xs text-black/70 dark:text-stone-300 focus:outline-none focus:border-[#b8864d]"
              >
                <option value="all">
                  {t('mcp.filterAll') || 'All Directions'}
                </option>
                <option value="inbound">
                  {t('mcp.filterInbound') || 'Inbound (Server)'}
                </option>
                <option value="outbound">
                  {t('mcp.filterOutbound') || 'Outbound (Tools)'}
                </option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-lg border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#181411] text-xs text-black/70 dark:text-stone-300 focus:outline-none focus:border-[#b8864d]"
              >
                <option value="all">
                  {t('mcp.filterStatusAll') || 'All Statuses'}
                </option>
                <option value="success">
                  {t('mcp.filterStatusSuccess') || 'Success only'}
                </option>
                <option value="error">
                  {t('mcp.filterStatusError') || 'Errors only'}
                </option>
              </select>

              {/* Search Bar */}
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
                />
                <input
                  type="text"
                  placeholder={t('common.search') || 'Search logs...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadLogs()}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#181411] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d] w-48 sm:w-56"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadLogs}
                disabled={isLogsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-200 dark:border-[#2d251d] bg-light-secondary dark:bg-[#201a15] text-xs text-black/70 dark:text-stone-300 hover:text-[#b8864d] transition"
              >
                <RefreshCw
                  size={13}
                  className={isLogsLoading ? 'animate-spin' : ''}
                />
                <span>{t('mcp.refreshLogs') || 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={handleClearLogs}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/20 text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 text-xs transition"
              >
                <Trash2 size={13} />
                <span>{t('mcp.clearLogs') || 'Clear Logs'}</span>
              </button>
            </div>
          </div>

          {/* Activity Logs List */}
          {isLogsLoading ? (
            <div className="py-12 flex flex-col items-center justify-center text-black/40 dark:text-stone-500">
              <RefreshCw className="w-5 h-5 animate-spin mb-2" />
              <span className="text-xs">
                {t('common.loading') || 'Loading logs...'}
              </span>
            </div>
          ) : logs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-light-200 dark:border-[#2d251d] p-8 text-center">
              <Activity className="w-8 h-8 text-black/30 dark:text-stone-600 mx-auto mb-2" />
              <p className="text-xs text-black/60 dark:text-stone-400">
                {t('mcp.noLogs') || 'No MCP activity recorded yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => {
                const isExpanded = expandedLogId === log.id;
                const formattedDate = new Date(log.createdAt).toLocaleString(
                  undefined,
                  {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  },
                );

                return (
                  <div
                    key={log.id}
                    className="rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/30 dark:bg-[#181411] transition hover:border-[#b8864d]/30 overflow-hidden"
                  >
                    <div
                      onClick={() =>
                        setExpandedLogId(isExpanded ? null : log.id)
                      }
                      className="p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Direction Badge */}
                        <div
                          className={`p-2 rounded-lg shrink-0 ${
                            log.direction === 'inbound'
                              ? 'bg-blue-500/15 text-blue-500 border border-blue-500/30'
                              : 'bg-purple-500/15 text-purple-500 border border-purple-500/30'
                          }`}
                        >
                          {log.direction === 'inbound' ? (
                            <ArrowDownLeft size={15} />
                          ) : (
                            <ArrowUpRight size={15} />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-black dark:text-stone-100 font-mono">
                              {log.toolName || log.method}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded-full ${
                                log.direction === 'inbound'
                                  ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400'
                                  : 'bg-purple-500/20 text-purple-600 dark:text-purple-400'
                              }`}
                            >
                              {log.direction}
                            </span>
                            <span className="text-[10px] text-black/50 dark:text-stone-400 font-mono">
                              {log.serverName}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[11px] text-black/50 dark:text-stone-400 mt-1 flex-wrap">
                            <span>
                              {t('mcp.callerLabel') || 'Caller'}:{' '}
                              <strong className="text-black/80 dark:text-stone-300">
                                {log.apiKeyName ||
                                  log.callerUser ||
                                  'Anonymous'}
                              </strong>
                            </span>
                            {log.clientIp && <span>• IP: {log.clientIp}</span>}
                            {log.userAgent && (
                              <span
                                className="truncate max-w-[200px]"
                                title={log.userAgent}
                              >
                                • {log.userAgent}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                        <span className="text-[11px] text-black/40 dark:text-stone-500">
                          {formattedDate}
                        </span>

                        <span className="text-xs font-mono text-black/60 dark:text-stone-400">
                          {log.durationMs}ms
                        </span>

                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            log.status === 'success'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30'
                          }`}
                        >
                          {log.status === 'success' ? 'OK' : 'ERROR'}
                        </span>

                        {isExpanded ? (
                          <ChevronUp
                            size={14}
                            className="text-black/40 dark:text-stone-500"
                          />
                        ) : (
                          <ChevronDown
                            size={14}
                            className="text-black/40 dark:text-stone-500"
                          />
                        )}
                      </div>
                    </div>

                    {/* Expanded Payload & Result details */}
                    {isExpanded && (
                      <div className="p-3.5 border-t border-light-200 dark:border-[#2d251d] bg-black/[0.02] dark:bg-black/20 space-y-3">
                        {/* Output or Error Summary */}
                        {log.outputSummary && (
                          <div>
                            <span className="text-[10px] uppercase font-bold tracking-wider text-black/50 dark:text-stone-400 block mb-1">
                              {t('mcp.outputResult') || 'Result / Output'}
                            </span>
                            <div className="p-2.5 rounded-lg bg-light-primary dark:bg-[#130f0c] border border-light-200 dark:border-[#2d251d] text-xs font-mono text-black/80 dark:text-stone-300 whitespace-pre-wrap max-h-40 overflow-y-auto">
                              {log.outputSummary}
                            </div>
                          </div>
                        )}

                        {log.errorMessage && (
                          <div>
                            <span className="text-[10px] uppercase font-bold tracking-wider text-red-500 block mb-1">
                              {t('common.error') || 'Error Message'}
                            </span>
                            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs font-mono text-red-600 dark:text-red-400 whitespace-pre-wrap">
                              {log.errorMessage}
                            </div>
                          </div>
                        )}

                        {/* Input Arguments */}
                        {log.inputPayload && (
                          <div>
                            <span className="text-[10px] uppercase font-bold tracking-wider text-black/50 dark:text-stone-400 block mb-1">
                              {t('mcp.inputArgs') || 'Input Arguments'}
                            </span>
                            <pre className="p-2.5 rounded-lg bg-light-primary dark:bg-[#130f0c] border border-light-200 dark:border-[#2d251d] text-xs font-mono text-black/80 dark:text-stone-300 overflow-x-auto max-h-48">
                              {JSON.stringify(log.inputPayload, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Server Modal */}
      <Transition show={isAddOpen} as={React.Fragment}>
        <Dialog as="div" className="relative z-[9999]" onClose={closeModal}>
          <TransitionChild
            as={React.Fragment}
            enter="ease-out duration-200"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <DialogBackdrop className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" />
          </TransitionChild>

          <div className="fixed inset-0 z-10 overflow-y-auto p-4 flex items-center justify-center">
            <TransitionChild
              as={React.Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <DialogPanel className="relative transform overflow-hidden rounded-2xl bg-light-primary dark:bg-[#181411] border border-light-200 dark:border-[#2d251d] text-left shadow-2xl transition-all w-full max-w-lg max-h-[90vh] flex flex-col">
                <form
                  onSubmit={handleSubmitServer}
                  className="flex flex-col h-full max-h-[90vh] overflow-hidden"
                >
                  {/* Header */}
                  <div className="px-6 py-4 border-b border-light-200 dark:border-[#2d251d] flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-[#b8864d]/15 text-[#b8864d]">
                        {editingServer ? (
                          <Pencil className="w-4 h-4" />
                        ) : (
                          <Plug className="w-4 h-4" />
                        )}
                      </div>
                      <DialogTitle
                        as="h3"
                        className="text-sm font-semibold text-black dark:text-stone-100"
                      >
                        {editingServer
                          ? t('mcp.editServerModalTitle') || 'Edit MCP Server'
                          : t('mcp.addServerModalTitle') ||
                            'Connect New MCP Server'}
                      </DialogTitle>
                    </div>
                    <button
                      type="button"
                      onClick={closeModal}
                      className="p-1.5 rounded-lg text-black/40 dark:text-stone-500 hover:text-black dark:hover:text-stone-200 transition"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Scrollable Form Body */}
                  <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    {/* Preset Selector */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                        {t('mcp.selectPreset') || 'Preset / Template'}
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyPreset('custom')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition text-left ${
                            selectedPreset === 'custom'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          ⚙️ {t('mcp.presetCustom') || 'Custom Server'}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('firecrawl')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition text-left truncate ${
                            selectedPreset === 'firecrawl'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          🔥 Firecrawl (stdio)
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('firecrawl_sse')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition text-left truncate ${
                            selectedPreset === 'firecrawl_sse'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          🔥{' '}
                          {t('mcp.presetFirecrawlLocal') ||
                            'Firecrawl (Local REST)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('crawl4ai_sse')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition text-left truncate ${
                            selectedPreset === 'crawl4ai_sse'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          ⚡ Crawl4AI (SSE)
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('crawl4ai_stdio')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition text-left truncate ${
                            selectedPreset === 'crawl4ai_stdio'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          🐍 Crawl4AI (Python)
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('presenton')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition text-left truncate ${
                            selectedPreset === 'presenton'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          📊 Presenton (SSE)
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                        {t('mcp.serverName') || 'Server Name'} *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Filesystem, GitHub, Postgres"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                        {t('mcp.transport') || 'Transport Type'}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setFormTransport('stdio')}
                          className={`px-3 py-2 rounded-xl border text-xs font-medium transition ${
                            formTransport === 'stdio'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          stdio (Local Process)
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormTransport('sse')}
                          className={`px-3 py-2 rounded-xl border text-xs font-medium transition ${
                            formTransport === 'sse'
                              ? 'border-[#b8864d] bg-[#b8864d]/10 text-[#b8864d]'
                              : 'border-light-200 dark:border-[#2d251d] text-black/60 dark:text-stone-400'
                          }`}
                        >
                          SSE (Remote HTTP)
                        </button>
                      </div>
                    </div>

                    {formTransport === 'stdio' ? (
                      <>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                            {t('mcp.command') || 'Executable Command'} *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. npx, uvx, python3, /usr/local/bin/my-tool"
                            value={formCommand}
                            onChange={(e) => setFormCommand(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs font-mono text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                            {t('mcp.args') || 'Arguments (space-separated)'}
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. -y @modelcontextprotocol/server-filesystem /path"
                            value={formArgs}
                            onChange={(e) => setFormArgs(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs font-mono text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                          />
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                          {t('mcp.url') || 'SSE Server URL'} *
                        </label>
                        <input
                          type="url"
                          required
                          placeholder="https://mcp-server.example.com/sse"
                          value={formUrl}
                          onChange={(e) => setFormUrl(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                        />
                      </div>
                    )}

                    {/* Presenton Helper */}
                    {(selectedPreset === 'presenton' ||
                      formName.toLowerCase().includes('presenton')) && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-400">
                        <p className="font-semibold mb-1">
                          {t('mcp.presetPresenton') ||
                            'Presenton Presentation Generator (SSE)'}
                        </p>
                        <p className="text-[11px] leading-relaxed">
                          {t('mcp.presentonTip') ||
                            'Connects to your local or self-hosted Presenton instance. Run with: docker compose --profile presenton up -d'}
                        </p>
                      </div>
                    )}

                    {/* Firecrawl API Key & Endpoint Helper */}
                    {(selectedPreset === 'firecrawl' ||
                      selectedPreset === 'firecrawl_sse' ||
                      formName.toLowerCase().includes('firecrawl')) && (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                            {t('mcp.firecrawlApiUrlLabel') ||
                              'Firecrawl API URL (optional for self-hosted)'}
                          </label>
                          <input
                            type="text"
                            placeholder={
                              t('mcp.firecrawlApiUrlPlaceholder') ||
                              'e.g. http://host.docker.internal:3002 or https://api.firecrawl.dev'
                            }
                            value={formFirecrawlApiUrl}
                            onChange={(e) =>
                              setFormFirecrawlApiUrl(e.target.value)
                            }
                            className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs font-mono text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                          />
                          <p className="text-[10px] text-black/40 dark:text-stone-500 mt-1">
                            {t('mcp.firecrawlApiUrlTip') ||
                              'For self-hosted Firecrawl, specify the API endpoint. In Docker, use host.docker.internal:3002.'}
                          </p>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                            {t('mcp.apiKeyLabel') ||
                              'Firecrawl API Key (optional for self-hosted)'}
                          </label>
                          <input
                            type="password"
                            placeholder={
                              t('mcp.apiKeyPlaceholder') ||
                              'fc-xxxxxxxxxxxxxxxx'
                            }
                            value={formApiKey}
                            onChange={(e) => setFormApiKey(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs font-mono text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Crawl4AI API Token Helper */}
                    {(selectedPreset === 'crawl4ai_sse' ||
                      selectedPreset === 'crawl4ai_stdio' ||
                      formName.toLowerCase().includes('crawl4ai')) && (
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                          {t('mcp.crawl4aiTokenLabel') ||
                            'Crawl4AI API Token (optional)'}
                        </label>
                        <input
                          type="password"
                          placeholder={
                            t('mcp.crawl4aiTokenPlaceholder') ||
                            'e.g. test_api_code or token'
                          }
                          value={formCrawl4aiToken}
                          onChange={(e) => setFormCrawl4aiToken(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs font-mono text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                        />
                        <p className="text-[10px] text-black/40 dark:text-stone-500 mt-1">
                          {t('mcp.crawl4aiTokenTip') ||
                            'Used for authenticated Crawl4AI instances. Defaults to test_api_code if unset.'}
                        </p>
                      </div>
                    )}

                    {/* General Environment Variables */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#b8864d] mb-1">
                        {t('mcp.envVarsLabel') ||
                          'Environment Variables (KEY=VALUE per line)'}
                      </label>
                      <textarea
                        rows={2}
                        placeholder={
                          selectedPreset === 'crawl4ai_sse' ||
                          selectedPreset === 'crawl4ai_stdio' ||
                          formName.toLowerCase().includes('crawl4ai')
                            ? 'CRAWL4AI_API_TOKEN=your_token\nCRAWL4AI_BASE_URL=http://localhost:11235'
                            : selectedPreset === 'firecrawl' ||
                                formName.toLowerCase().includes('firecrawl')
                              ? 'FIRECRAWL_API_KEY=your_key\nCUSTOM_VAR=value'
                              : selectedPreset === 'presenton' ||
                                  formName.toLowerCase().includes('presenton')
                                ? 'PRESENTON_API_KEY=your_key\nCUSTOM_VAR=value'
                                : 'VARIABLE_NAME=value\nCUSTOM_VAR=value'
                        }
                        value={formEnv}
                        onChange={(e) => setFormEnv(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#2d251d] bg-light-secondary/60 dark:bg-[#1b1713] text-xs font-mono text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      />
                    </div>
                  </div>

                  {/* Fixed Footer */}
                  <div className="px-6 py-3.5 border-t border-light-200 dark:border-[#2d251d] bg-light-secondary/20 dark:bg-[#14100d] flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-3.5 py-1.5 rounded-xl border border-light-200 dark:border-[#2d251d] text-xs font-medium text-black/70 dark:text-stone-300 hover:bg-black/5 dark:hover:bg-white/5 transition"
                    >
                      {t('common.cancel') || 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-[#b8864d] hover:bg-[#a6743b] text-xs font-medium text-white transition shadow-sm"
                    >
                      {editingServer
                        ? t('mcp.saveChanges') || 'Save Changes'
                        : t('common.save') || 'Save Server'}
                    </button>
                  </div>
                </form>
              </DialogPanel>
            </TransitionChild>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
};

export default MCPSection;
