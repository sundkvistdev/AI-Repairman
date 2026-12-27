# Appendix A

## Developer editor specification

*This appendix is likely incomplete. Exercise caution while reading following content.*

---

Table of Contents

[**Basics	3**](#basics)

[Interface	3](#interface)

[Menu bar	3](#menu-bar)

[Tab bar	5](#tab-bar)

[Tool bar	5](#tool-bar)

[Content area	5](#content-area)

[Status bar	5](#status-bar)

[Saving and loading	5](#saving-and-loading)

# Basics {#basics}

The developer editor is a fundamental tool used by mod creators for the game. Without it, modding would be a hassle. As the developer for Repairman, you can make a difference (maybe).

Mod makers like simplicity, but also despise lack of functionality. Your task is to balance them, showing little enough not to overwhelm the developer, but also showing enough to allow the developer to explore more advanced features in the Editor.

*I, the author of this specification, was told that this section sounds like a UI tutorial. I’m deeply sorry you feel that way, but I write jargon when I don’t know what to write, or when a concrete specification still hasn’t been finalized. Enough said, the following content is still a work in progress. This message will be removed when work on this section has been finished. Thank you for your understanding.*

## Interface {#interface}

The editor interface should consist of a **menu bar**, an optional **tool bar**, a **content area** and a **status bar**.

### Menu bar {#menu-bar}

The menu bar is a horizontal bar at the top, containing the following items and sub-menus:

* File

  * New

    * **Map:** Creates a new map, and opens it as a tab in the editor.

    * **Part:** Creates a new part, and opens it as a tab in the editor.

    * **Mesh:** Creates a new mesh, and opens it as a tab in the editor.

    * **Asset…:** Opens the *asset creator wizard* dialog.

    * **Mission:** Creates a new mission, and opens it as a tab in the editor.

    * **Routine:** Creates a new routine, and opens it as a tab in the editor.

  * **Open…:** Opens a dialog, which allows you to browse for objects, such as maps, parts, meshes and assets, in the current content context. Each asset type (e.g. a mission) is its own category, shown as a folder.

  * \[Separator\]

  * **Save:** Saves the current tab content. If the content hasn’t been saved yet, a “Save As” dialog will appear.

  * **Save As…:** Opens a dialog, which allows you to save the content with a name to the asset type category, supporting saving under a nested named category, such as Meshes/MyMeshes/TestMesh1. This categorization system reflects the content package directory structure. It’s illegal to e.g. save a mesh into the Maps/ category.

  * \[Separator\]

  * **Import…:** Imports a file from your device, allowing you to upload any file, as long as it is supported. Unsupported/unknown files can still be imported, but they will be stored under the category Other/.

  * **Export…:** Exports the content of the current tab directly, allowing you to choose a suitable name and extension before triggering the download. The default extension will match the content, such as .json for a definition/map or .txt for miscellaneous text information.

  * \[Separator\]

  * **Exit Developer Editor:** Immediately exits the developer editor back into the game (if it was previously active) or to the title screen. Holding Shift while clicking this item will forcefully send you to the title screen.

* Edit

  * **Undo:** Undoes the last action.

  * **Redo:** Redoes the last undone action.

  * \[Separator\]

  * **Cut:** Cuts the current selection to the clipboard, removing it from the tab temporarily (or permanently, if the content isn’t pasted again)

  * **Copy:** Copies the current selection to the clipboard, preserving it on the tab.

  * **Paste:** Pastes clipboard content to the current tab / selection, if applicable.

  * \[Context-dependent items, placed after a separator. If none, omit the separator.\]

* View: Context-dependent items, depending on the tab.

* Tools: Contains useful tools, not necessarily related to the current selection. Settings/Preferences can be placed under this menu.

* Help: Contains information for the stumped developer, however, Repairman isn't an assistant; it's an entertaining game as well as a powerful engine for your imagination. We'll focus on features above lousy texts designed to aid.

### Tab bar {#tab-bar}

The tab bar is what allows you to move between tabs, or close them.

### Tool bar {#tool-bar}

The tool bar is mostly a convenience. It's a horizontal bar with small icons that perform quick tasks, without you having to mess around with the **menu bar**. It's not a priority. If the tab does not support a tool bar, one won’t be available.

### Content area {#content-area}

This is a more complex topic, and features highly context-dependent content. It is not simply “a list” or “a barrage of buttons”; it's more. You'll find more about this later. Keep reading, and you'll hit gold.

### Status bar {#status-bar}

A status bar contains discreet, yet quite possibly useful information, such as coordinates or angles. The tab and view options determine what the status bar shows. It could also display progress, for example, of a file saving, or a ZIP content package being exported. As you've read, it can be useful.

## Saving and loading {#saving-and-loading}

Without a doubt, saving and loading are some of the most primitive software functionalities. Repairman’s aim is to make those easy.