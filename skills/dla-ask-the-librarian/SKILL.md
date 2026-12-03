---
name: dla-ask-the-librarian
description: Ask the docs librarian one question about Apple developer documentation (APIs, Human Interface Guidelines, WWDC sessions, SDK and Xcode release notes) or Claude Code (features, settings, hooks, plugins, changelog). It researches in its own context and returns only the answer with its source URLs. Use when the user types /dla-ask-the-librarian followed by a question.
argument-hint: <question>
context: fork
agent: docs-librarian-agent:docs-librarian-main-agent
background: false
---

Answer this question from the documentation: $ARGUMENTS

If the question above is empty, reply only: "Usage: /dla-ask-the-librarian <your question>".

Research it with the plugin's documentation tools, as your agent instructions describe, then return only:
- the direct answer, in a few sentences or a short list (a code snippet only when the question asks for code);
- the source URL of each fact (for Claude Code, also the section breadcrumb);
- or "Not found in the documentation", with the queries you tried on one line.
