const timing = `stateDiagram-v2
  state Feed <<fork>>
  state Latch <<join>>

  [*] --> Feed
  Feed --> Fast
  Feed --> Medium
  Feed --> Slow
  Fast --> Latch
  Medium --> Latch
  Slow --> Latch
  Latch --> [*]

  %% @time Fast 1
  %% @time Medium 2.4
  %% @time Slow 4.2`

export const examples={
  clutch:['Three speeds',timing],
  fault:['Deadlock',timing.replace('<<fork>>','<<choice>>')],
  sort:['Switchyard',`stateDiagram-v2
  [*] --> Switch
  state Switch <<choice>>
  Switch --> Express : Direct
  Switch --> Wash : Rework
  Wash --> Dry
  Dry --> Pack
  Express --> Pack
  Pack --> [*]
  %% @time Express 0.8
  %% @time Wash 3.6
  %% @time Dry 2.2`],
  loop:['Escapement',`stateDiagram-v2
  [*] --> Wind
  Wind --> Drive
  Drive --> Return
  state Return <<choice>>
  Return --> Wind : Repeat
  Return --> [*] : Eject
  %% @time Wind 1.1
  %% @time Drive 2.5`],
  press:['Print works',`flowchart LR
  Roll --> Split
  subgraph Ink
    C[Cyan] --> M[Magenta]
    Y[Yellow] --> K[Black]
  end
  Split --> C & Y
  M & K --> Press
  Press --> Sheet
  %% @join Press
  %% @time C 1.1
  %% @time M 1.4
  %% @time K 2.7`]
}
