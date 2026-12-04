# Minimal copyable novel records

Use these templates as a logical model; store in author-approved files/pages or tables, adapt to existing systems, and omit unused columns. Examples of IDs are illustrative placeholders, not established plot facts. Keep source locations and status on every consequential row.

## Project index

```yaml
project_id: PROJECT-001
project_title: ''
series: ''
book: ''
editor: ''
workspace_locator: ''
manuscript_locator: ''
records:
  story_bible: ''
  characters: ''
  plot_and_scenes: ''
  timeline_and_knowledge: ''
  style_guide: ''
  decision_log: ''
revision: 0
last_verified: ''
collaboration_mode: discovery-writing
```

## Canon register

| Fact ID | Statement | Scope/effective event | Status | Source anchor | Visibility |
|---|---|---|---|---|---|
| F-001 | | | proposed | | author-only |

## Character register

| Character ID | Name / aliases | Role / POV | Want / need / fear | Voice and behavior | Arc start / current state | Last seen (scene) | Status / evidence |
|---|---|---|---|---|---|---|---|
| C-001 | | | | | | | proposed |

Relationship edges:

| Edge ID | From | To | Direction/type | Public/private | Valid from/to | Status / evidence |
|---|---|---|---|---|---|---|
| R-001 | C-001 | | | | | proposed |

## Plot map

| Thread ID | Name/type | Owner | Dramatic question / stakes | Opened at | Key dependencies | Clue / payoff IDs | State | Status / evidence |
|---|---|---|---|---|---|---|---|---|
| P-001 | | | | | | | unopened | proposed |

## Scene ledger

| Scene ID | Chapter / order | Time / place | POV | Entry state | Goal/conflict/turn | Exit state | Thread IDs | Knowledge changes | Status / evidence |
|---|---|---|---|---|---|---|---|---|---|
| S-001 | | | | | | | | | draft |

## Timeline

| Event ID | Story time / relative order | Duration | Location | Participants | Consequence / dependency | Revealed at | Status / evidence |
|---|---|---|---|---|---|---|---|
| E-001 | | | | | | | proposed |

## Knowledge ledger

| Knowledge ID | Fact/claim ID | Knower | State (learned/suspected/misbelieved/etc.) | Effective event | Source scene | Status / evidence |
|---|---|---|---|---|---|---|
| K-001 | | | | | | proposed |

## Style profile

```yaml
editor: ''
mode: working-manuscript
voice:
  tense: ''
  pov: ''
  narrative_distance: ''
  tone: ''
  diction_and_dialogue: ''
  intentional_exceptions: []
format:
  page_size: US Letter
  margins_inches: 1
  body_font: Times New Roman
  font_pt: 12
  alignment: left
  line_spacing: double
  first_line_indent_inches: 0.5
  paragraph_before_pt: 0
  paragraph_after_pt: 0
  opening_paragraph_exception: none
  chapter_heading: centered; new page
  scene_break: '* * *'
  headers_page_numbers: only if requested
  exceptions: []
```

## Decision log / checkpoint

| Revision | Date | Affected IDs | Before → after | Source | Approval / status | Saved locations / unresolved conflicts |
|---|---|---|---|---|---|---|
| 0 | | | | | proposed | |

Session checkpoint (if no workspace access, return this as a proposed portable update):

- Project and base revision:
- Manuscript chapters/scenes reviewed and unavailable:
- New confirmed facts and source anchors:
- Proposed changes requiring approval:
- Character, relationship and knowledge changes:
- Plot thread and timeline changes:
- Possible continuity conflicts / retcon impact:
- Next scene entry state and open questions:
- Verified saved records (or not saved):
