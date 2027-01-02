# Current

## Mechanism · 2 January 2027

[Three speeds](/mermaid) feeds three wheels from a single fork. Each carries a ball through half a turn. The first two balls wait until the slow wheel finishes. Then the latch releases a single ball into the cup.

[Deadlock](/mermaid?sample=fault) changes one word in the same machine. A `<<choice>>` replaces the `<<fork>>`. The selector only feeds one wheel, so the latch waits forever for the other two inputs. Try changing which wheel runs. Can a different route ever open this latch?

The comparison under the controls swaps that one word and reruns the machine. Open **Source** to see what changed. The experiment takes its cue from [DyGram / Machine](https://github.com/christopherdebeer/machine), where diagram structure can describe behaviour. Current gives a subset of Mermaid its own execution rules.

### Working the machine

- Tap a wheel to brake it and tap again to release. Other wheels continue. If the wheel already finished its last job, the playhead moves back into that turn.
- Tap a red selector to cycle its exits in source order. The selected route is read at dispatch. If the last dispatch has passed, the playhead moves back to let you change it.
- Pause, scrub or step to the next arrival or completion. Changes at an earlier time replace later interventions. Replay retains your actions. The circular arrow or red start button clears them.
- Drag to turn, pinch or scroll to zoom, and move two fingers together or Shift-drag to pan. The target resets the view. **Aa** toggles names. Space toggles playback and Right Arrow steps when the page has focus.
- Open **Source**, edit the text and choose **Build & run**. Custom source stays in this tab. Use `?sample=clutch&t=6.7` to open a preset paused at a specific time. Reduced motion starts paused.

### Other experiments

- [Switchyard](/mermaid?sample=sort) has a direct route and a longer wash and dry cycle. Tap Switch to choose the other route.
- [Escapement](/mermaid?sample=loop) recirculates a ball. Turn Return to Eject to break the cycle.
- [Print works](/mermaid?sample=press) groups two pairs of wheels on a common bed and synchronises them at Press.

### Source

```mermaid
stateDiagram-v2
  state Feed <<fork>>
  state Latch <<join>>
  [*] --> Feed
  Feed --> Fast
  Feed --> Slow
  Fast --> Latch
  Slow --> Latch
  Latch --> [*]
  %% @time Fast 1
  %% @time Slow 4
```

The reader accepts flat stateDiagram and stateDiagram-v2, simple graph and flowchart syntax, and indented mindmaps. Use one transition per line in a state diagram. In flowcharts you can chain arrows, group endpoints with `&`, write labels in brackets and group parts with subgraph and end. The machine reads routes in declaration order, from the written left endpoint to the right endpoint. Direction hints do not dictate the camera. Text on routes describes them. It never executes as a condition.

A state diagram starts at `[*]` when present. Otherwise sources feed once, with the first declared node as fallback for a closed cycle. A state with several exits or a flowchart diamond with several exits selects one route. Other branches send a copy to every exit. An ordinary wheel services arrivals in order. A join consumes one arrival per incoming rail before it can run. A terminal accepts the result.

Use `%% @time Part 2.5` on its own line for a duration in seconds from 0.25 to 15. Use `%% @join Part`, `%% @choice Part` or `%% @fork Part` to assign a role by node ID. These comments are specific to Current.

### Scope

The machine is a deterministic event simulation. Rail transit times are assigned by the layout and wheel times are set by the source. Gravity and collisions do not determine execution. The solver bounds cycles and expanding branches at around 70 simulated seconds or 1,024 arrivals. Long queues can share a visible position. Dense crossings, long names and large graphs can obscure parts. The reader limits input to 100 nodes, 220 connections and 24,000 characters.

WebGL 2 draws the geometry, shadows, moving parts and labels. The source editor and transport are native browser controls. Composite states, executable guards, embedded HTML and Mermaid styling are outside this reader. The label atlas covers Latin-1.
