## Streaming sessions

Lead text of the streaming sessions section.

<details>
  <summary>See the same operation in V1</summary>

<!-- synthetic line added for TRDD-WXJTXCAY inc5b test 33; not in the live page -->
## Synthetic heading inside details

  ```typescript theme={null}
  import { query } from "@anthropic-ai/claude-agent-sdk";

  const q = query({
    prompt: "What is 2 + 2?",
    options: { model: "claude-opus-4-7" }
  });

  for await (const msg of q) {
    if (msg.type === "result" && msg.subtype === "success") {
      console.log(msg.result);
    }
  }
  ```
</details>

### Basic session

Body of the basic session.

## Availability

<table>
  <thead>
    <tr>
      <th>Feature</th>
      <th>Claude subscription</th>
      <th>Anthropic Console</th>
    </tr>
  </thead>

  <tbody>
    <tr>
      <td>[Web search](/docs/en/tools-reference#websearch-tool-behavior)</td>
      <td>✓</td>
      <td>See note <sup>[1](#fn1)</sup></td>
    </tr>

    <tr>
      <td>[Fast mode](/docs/en/fast-mode)</td>
      <td>✓ ([Owner-enabled](/docs/en/fast-mode#enable-fast-mode-for-your-organization) on Team and Enterprise)</td>
      <td>✗</td>
    </tr>
  </tbody>
</table>

<video autoPlay muted loop playsInline src="https://mintcdn.com/claude-code/ITvjicPxe1SM3GX7/images/whats-new/agent-view.mp4?fit=max&auto=format&n=ITvjicPxe1SM3GX7&q=85&s=0eefe6cbe75464c8f7902bba630ab7a4" />

<sup>1</sup> On Google Cloud's Agent Platform, web search is available for Opus 4, Sonnet 4, Haiku 4.5, and later models.
