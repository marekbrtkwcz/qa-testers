// Project validator entry point. The checks live in scripts/validate/lib/*.mjs
// (util, plugins, skills, agents, evals, hooks, repo-scripts); this file only
// wires them in the same order as before the split and prints the summary.
//
// Run: node scripts/validate.mjs [--smoke-all-mcp] [--skip-k6-mcp] [--write-index]

import { errors, counts } from './validate/lib/util.mjs';
import { checkPlugins, checkGuideReferences, checkRepoPathReferences, checkGeneratedArtifacts, checkResources } from './validate/lib/plugins.mjs';
import { checkSkills, checkAlwaysOnInvariantParity, checkRules, checkKnowledgeSync, checkKnowledgeHostConstraints, checkSkillsIndex, checkSkillTriggerCollisions } from './validate/lib/skills.mjs';
import { checkAgents, checkMcp, checkMcpReadmeDocs, checkVersionDocs, checkK6Version, checkMcpSmokeTests, checkMcpSmokeTestHarness } from './validate/lib/agents.mjs';
import { checkEvals } from './validate/lib/evals.mjs';
import { checkHooks, checkHookMatchCoverage, checkHookSmokeTests } from './validate/lib/hooks.mjs';
import { checkRepoScripts } from './validate/lib/repo-scripts.mjs';

try {
  checkPlugins();
  checkGuideReferences();
  const skillsByName = checkSkills();
  checkAlwaysOnInvariantParity(skillsByName);
  const agentFiles = checkAgents();
  const mcpServers = checkMcp(agentFiles);
  checkMcpReadmeDocs(mcpServers);
  checkVersionDocs(mcpServers);
  checkK6Version();
  checkMcpSmokeTests(mcpServers);
  checkMcpSmokeTestHarness();
  checkGeneratedArtifacts();
  checkResources();
  checkRepoPathReferences();
  const ruleFiles = checkRules();
  checkKnowledgeSync(ruleFiles);
  checkKnowledgeHostConstraints();
  checkSkillsIndex(skillsByName);
  checkSkillTriggerCollisions(skillsByName);
  checkEvals(skillsByName);
  const hookRegistrations = checkHooks();
  checkHookMatchCoverage(hookRegistrations);
  checkHookSmokeTests(skillsByName, hookRegistrations);
  checkRepoScripts();
} catch (error) {
  errors.push(`validator crashed: ${error.stack || error.message}`);
}

if (errors.length) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Validation passed: ${counts.plugins} plugins, ${counts.skills} skills, ${counts.agents} agents, ${counts.rules} rules, ${counts.knowledgeSyncs} knowledge syncs, ${counts.knowledgeFiles} knowledge files, ${counts.mcpDocRefs} MCP doc refs, ${counts.versionDocRefs} version doc refs, ${counts.resourceRefs} resource refs, ${counts.hooks} hooks, ${counts.hookSmokeTests} hook smoke tests, ${counts.hookMatchChecks} hook match checks, ${counts.scriptChecks} script checks, ${counts.triggerAdvisories} trigger advisories, ${counts.guides} guides, ${counts.guideRefs} guide refs, ${counts.evalCases} eval cases, ${counts.evalPyFiles} eval Python files.`);
