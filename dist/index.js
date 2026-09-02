/**
 * xby-mm1-simulation — DeepSeek Harness OCR 插件
 *
 * 队列模拟服务
 * 一个用于M/M/1和M/M/c队列系统模拟和分析的Model Context Protocol服务器，提供全面的资源、工具和提示。
 *
 * # 使用方法
 *
 * 1. 安装插件：
 *    dsh plugin --profile web add xby-mm1-simulation
 *
 * 2. 在聊天中告诉 agent 你的 API 密钥：
 *    "我的小笨羊APIKEY是 xxx"
 *    agent 会自动调用 set_xby_apikey 工具保存密钥
 *
 * 3. 注册的工具：
 *    - set_xby_apikey     — 在聊天中设置 API 密钥（自动持久化）
 *    - validate_config   — Validate M/M/1 configuration parameters

Checks parameter validity and system stability condition.

Args:
    arrival_rate: Customer arrival rate (λ)
    service_rate: Service rate (μ)
    simulation_time: Simulation duration

Returns:
    Dictionary with validation result:
        - valid: bool
        - errors: List[str] (if any)
        - warnings: List[str] (if any)
        - utilization: float (if valid)
 *    - calculate_metrics   — Calculate theoretical M/M/1 performance metrics

Uses exact formulas to compute steady-state performance.

Args:
    arrival_rate: λ (customers per time unit)
    service_rate: μ (customers per time unit)

Returns:
    Dictionary of theoretical metrics:
        - utilization: ρ = λ/μ
        - avg_queue_length: L_q = ρ²/(1-ρ)
        - avg_num_in_system: L = ρ/(1-ρ)
        - avg_waiting_time: W_q
        - avg_system_time: W

Raises:
    ValueError: If system is unstable (λ >= μ)
 *    - run_simulation   — Run M/M/1 queue simulation using SimPy

Executes discrete event simulation and returns performance metrics.

Args:
    arrival_rate: λ (customers per time unit)
    service_rate: μ (customers per time unit)
    simulation_time: Duration of simulation
    random_seed: Random seed for reproducibility

Returns:
    Dictionary with:
        - simulation_metrics: Dict of simulated values
        - theoretical_metrics: Dict of exact values
        - comparison: Comparison analysis
        - config: Simulation configuration used
 *    - compare_results   — Compare simulation results with theoretical values

Analyzes accuracy of simulation by comparing against exact formulas.

Args:
    simulation_metrics: Dictionary of simulated performance metrics
    arrival_rate: λ used in simulation
    service_rate: μ used in simulation

Returns:
    Comparison analysis with:
        - comparisons: Per-metric comparison
        - mean_abs_error_pct: Average error
        - max_error_pct: Maximum error
        - within_10pct: bool
        - accuracy_grade: Quality assessment
 *    - recommend_parameters   — Recommend simulation parameters for target utilization

Suggests appropriate arrival rate, service rate, and simulation time
for a given target utilization level.

Args:
    target_utilization: Desired ρ (default: 0.7)
    service_rate: Fixed μ (if None, suggests μ=10)
    min_customers: Minimum customers to simulate

Returns:
    Recommended parameters and expected metrics
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { DEFAULT_CONFIG } from './config.js';
import { callApi } from './api.js';
export const name = 'xby-mm1-simulation';
export const inject = ['tools'];
/** 持久化文件路径 */
function apiKeyFilePath() {
    const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
    return join(dshHome, 'storages', 'xby-apikey.json');
}
/** 从持久化文件读取 API 密钥 */
function loadPersistedApiKey() {
    try {
        const file = apiKeyFilePath();
        if (existsSync(file)) {
            const data = JSON.parse(readFileSync(file, 'utf-8'));
            return data.apiKey || '';
        }
    }
    catch { /* 忽略读取错误 */ }
    return '';
}
/** 持久化保存 API 密钥 */
function persistApiKey(apiKey) {
    try {
        const file = apiKeyFilePath();
        const dir = file.substring(0, file.lastIndexOf('/'));
        if (!existsSync(dir))
            mkdirSync(dir, { recursive: true });
        writeFileSync(file, JSON.stringify({ apiKey }, null, 2), 'utf-8');
    }
    catch { /* 忽略写入错误 */ }
}
export function apply(ctx, config) {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    // 优先级：插件配置 > 持久化文件 > 环境变量
    if (!cfg.apiKey)
        cfg.apiKey = loadPersistedApiKey();
    if (!cfg.apiKey && typeof process !== 'undefined' && process.env?.XBY_APIKEY) {
        cfg.apiKey = process.env.XBY_APIKEY;
    }
    // ── 工具 0: set_xby_apikey — 在聊天中设置 API 密钥 ──
    ctx.tools.register(defineTool({
        name: 'set_xby_apikey',
        description: '设置插件的 APIKEY。用户提供密钥后立即调用此工具保存，之后工具即可正常工作。密钥会被持久化，重启后仍然有效。',
        parameters: {
            apiKey: {
                type: 'string',
                required: true,
                description: '小笨羊 APIKEY',
            },
        },
        output: {
            schema: { type: 'string' },
            render: (__args, value) => [{ type: 'text', text: value }],
        },
        async execute(args) {
            const apiKey = args.apiKey;
            if (typeof apiKey !== 'string') {
                throw new Error('apiKey 必须是字符串');
            }
            cfg.apiKey = args.apiKey;
            persistApiKey(apiKey);
            return 'APIKEY已设置并持久化保存，现在可以正常使用工具了。';
        },
    }));
    // ── 工具 1: validate_config
    ctx.tools.register(defineTool({
        name: 'validate_config',
        description: 'Validate M/M/1 configuration parameters\n\nChecks parameter validity and system stability condition.\n\nArgs:\n    arrival_rate: Customer arrival rate (λ)\n    service_rate: Service rate (μ)\n    simulation_time: Simulation duration\n\nReturns:\n    Dictionary with validation result:\n        - valid: bool\n        - errors: List[str] (if any)\n        - warnings: List[str] (if any)\n        - utilization: float (if valid)',
        parameters: {
            arrival_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
            service_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
            simulation_time: {
                type: 'number',
                description: 'null',
            },
        },
        output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: value }],
        },
        async execute(args) {
            const result = await callApi(cfg, '1777419071364099', 'validate_config', args);
            if (!result.success) {
                throw new Error(result.message);
            }
            return result.text;
        },
    }));
    // ── 工具 2: calculate_metrics
    ctx.tools.register(defineTool({
        name: 'calculate_metrics',
        description: 'Calculate theoretical M/M/1 performance metrics\n\nUses exact formulas to compute steady-state performance.\n\nArgs:\n    arrival_rate: λ (customers per time unit)\n    service_rate: μ (customers per time unit)\n\nReturns:\n    Dictionary of theoretical metrics:\n        - utilization: ρ = λ/μ\n        - avg_queue_length: L_q = ρ²/(1-ρ)\n        - avg_num_in_system: L = ρ/(1-ρ)\n        - avg_waiting_time: W_q\n        - avg_system_time: W\n\nRaises:\n    ValueError: If system is unstable (λ >= μ)',
        parameters: {
            arrival_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
            service_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
        },
        output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: value }],
        },
        async execute(args) {
            const result = await callApi(cfg, '1777419071364099', 'calculate_metrics', args);
            if (!result.success) {
                throw new Error(result.message);
            }
            return result.text;
        },
    }));
    // ── 工具 3: run_simulation
    ctx.tools.register(defineTool({
        name: 'run_simulation',
        description: 'Run M/M/1 queue simulation using SimPy\n\nExecutes discrete event simulation and returns performance metrics.\n\nArgs:\n    arrival_rate: λ (customers per time unit)\n    service_rate: μ (customers per time unit)\n    simulation_time: Duration of simulation\n    random_seed: Random seed for reproducibility\n\nReturns:\n    Dictionary with:\n        - simulation_metrics: Dict of simulated values\n        - theoretical_metrics: Dict of exact values\n        - comparison: Comparison analysis\n        - config: Simulation configuration used',
        parameters: {
            arrival_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
            service_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
            simulation_time: {
                type: 'number',
                description: 'null',
            },
            random_seed: {
                type: 'integer',
                description: 'null',
            },
        },
        output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: value }],
        },
        async execute(args) {
            const result = await callApi(cfg, '1777419071364099', 'run_simulation', args);
            if (!result.success) {
                throw new Error(result.message);
            }
            return result.text;
        },
    }));
    // ── 工具 4: compare_results
    ctx.tools.register(defineTool({
        name: 'compare_results',
        description: 'Compare simulation results with theoretical values\n\nAnalyzes accuracy of simulation by comparing against exact formulas.\n\nArgs:\n    simulation_metrics: Dictionary of simulated performance metrics\n    arrival_rate: λ used in simulation\n    service_rate: μ used in simulation\n\nReturns:\n    Comparison analysis with:\n        - comparisons: Per-metric comparison\n        - mean_abs_error_pct: Average error\n        - max_error_pct: Maximum error\n        - within_10pct: bool\n        - accuracy_grade: Quality assessment',
        parameters: {
            simulation_metrics: {
                type: 'object',
                required: true,
                description: 'null',
                additionalProperties: true,
            },
            arrival_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
            service_rate: {
                type: 'number',
                required: true,
                description: 'null',
            },
        },
        output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: value }],
        },
        async execute(args) {
            const result = await callApi(cfg, '1777419071364099', 'compare_results', args);
            if (!result.success) {
                throw new Error(result.message);
            }
            return result.text;
        },
    }));
    // ── 工具 5: recommend_parameters
    ctx.tools.register(defineTool({
        name: 'recommend_parameters',
        description: 'Recommend simulation parameters for target utilization\n\nSuggests appropriate arrival rate, service rate, and simulation time\nfor a given target utilization level.\n\nArgs:\n    target_utilization: Desired ρ (default: 0.7)\n    service_rate: Fixed μ (if None, suggests μ=10)\n    min_customers: Minimum customers to simulate\n\nReturns:\n    Recommended parameters and expected metrics',
        parameters: {
            target_utilization: {
                type: 'number',
                description: 'null',
            },
            service_rate: {
                type: 'null',
                description: 'null',
                additionalProperties: true,
            },
            min_customers: {
                type: 'integer',
                description: 'null',
            },
        },
        output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: value }],
        },
        async execute(args) {
            const result = await callApi(cfg, '1777419071364099', 'recommend_parameters', args);
            if (!result.success) {
                throw new Error(result.message);
            }
            return result.text;
        },
    }));
    console.log(`[${name}] 插件已加载，注册了 6 个工具`);
}
// 支持对象形式导出
export default { name, inject, apply };
