1. helpers.ts
2. history.ts
3. projects.ts
4. scenes.ts
5. artboards.ts
6. layers.ts
7. objects.ts
8. assets.ts
9. tables.ts
10. formulas.ts
11. spreadsheet.ts
12. charts.ts
13. ide.ts
14. runtime.ts
15. renderer.ts
16. imports.ts
17. exports.ts
18. index.ts

I think the next milestone should not be "more panels"

I think the biggest milestone now is making the runtime feel complete.

For example:

Preview behaves exactly like the published project.
Scene navigation never exits preview.
Variables update live.
Animations play.
Interactions chain together.
Timers work.
Keyboard shortcuts work.
Code blocks execute.
Browser Preview and IDE communicate.
Quiz objects can grade answers.

Once those work, Studio becomes much more than an editor—it becomes an authoring platform.


Files that should be rebuilt next

StudioWorkspace.tsx
StudioCanvas.tsx
StudioCanvasObject.tsx
StudioObjectRenderer.tsx
TextRenderer.tsx