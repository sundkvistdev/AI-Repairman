# Repairman[^1]

## The main specification for developers of Update Enhanced (2.0.0)

Authored by Sam Sundkvist in December of 2026

Initial revision

---

# Compliance and end-user protection {#compliance-and-end-user-protection}

The versioning of this specification (Update Enhanced) only applies to the engine, not any provided, pre-bundled, built-in or stock content, such as assets, in the form of textures, audio, meshes, maps, parts and other similar entries. This is a specification on the engine of Repairman, not a specification on any specific content package or “DLC” of any kind.

Only updates to the engine itself permit incrementing the version number *of the engine*, when in accordance with this specification. The engine version number is not associated with any content package version number, regardless if it is built-in or third-party.

After implementing (or updating a previous version of) Repairman as described in this specification, the game’s version should be 2.0.0 or later, as this is the specification for Update Enhanced. Incomplete or legacy implementations of Repairman are considered pre-Update Enhanced (\<2.0.0), and do not comply with this specification.

With ONLY the features specified in this specification in your engine, using a version number higher than 2.0.0 is deceptive, unless used exclusively for patches, not entirely new features.

A deceptive engine version is not compliant with this specification.

Table of Contents

[**Compliance and end-user protection	1**](#compliance-and-end-user-protection)

[**Namespaces and types	3**](#namespaces-and-types)

[Introduction	3](#introduction)

[Built-in schema types	3](#built-in-schema-types)

[**Repository file system structure	4**](#repository-file-system-structure)

[Files and directories	4](#files-and-directories)

[Game configuration	5](#game-configuration)

[Game asset system	6](#game-asset-system)

[Introduction	6](#introduction-1)

[Game manifest	6](#game-manifest)

[Game content manifest	7](#game-content-manifest)

[Versioned content manifest	7](#versioned-content-manifest)

[**Content Packages	8**](#content-packages)

[Introduction	8](#introduction-2)

[Package kinds	8](#package-kinds)

[Add-on packages	8](#add-on-packages)

[Replacer packages	8](#replacer-packages)

[Manifest file	9](#manifest-file)

[Checksum file	10](#checksum-file)

[Legacy packages	11](#legacy-packages)

[Deprecated files	11](#deprecated-files)

[Content upgrade	12](#content-upgrade)

[Introduction	12](#introduction-3)

[Version change basis	13](#version-change-basis)

[Example scenario	14](#example-scenario)

[**Scripts and their associated files	15**](#scripts-and-their-associated-files)

[**Instructions for major updates	16**](#instructions-for-major-updates)

# Namespaces and types {#namespaces-and-types}

## Introduction {#introduction}

Namespaces are the game’s way of grouping content based on the author. The main, reserved namespace used by stock game content is ghr.

## Built-in schema types {#built-in-schema-types}

The game relies on schema types for manifest/configuration validation and usage. In the table below, you’ll find all main schema types.

*Note that the table may be incomplete until this specification has been thoroughly verified and formalized.*

| ID | Description |
| :---- | :---- |
| ghr.GameConfiguration | The main game configuration, which defines where the game manifest resides among other things. |
| ghr.Game | The main game manifest. This determines basic metadata for the game, and where its content is located. |
| ghr.GameContent | The main game content manifest, which determines which content to load. |
| ghr.Content | The main manifest of a content package. |
| ghr.VersionedContent | The main version manifest of a content package ID directory. |

# Repository file system structure {#repository-file-system-structure}

## Files and directories {#files-and-directories}

Most of these file/directory locations aren’t *nailed down*, but they’re recommended. Only one file must exist, of which you’ll read more below. A generic repository file structure definition can be found below:

| Identifying description | File system path |
| :---- | :---- |
| Engine source code directory | src/ghr/ |
| Content system source code | src/ghr/content/ |
| Content system directory | public/ghr/ |
| Content system manifest | public/ghr/index.json |
| Content directory | public/ghr/content/ |
| Content manifest | public/ghr/content/index.json |
| Default content package | public/ghr/content/\<id\>/\<version\>/ |
| Older, unversioned content package | public/ghr/content/\<id\>/1.0.0/ |
| Content package manifest | public/ghr/content/\<id\>/\<version\>/index.json |

## Game configuration {#game-configuration}

The main game configuration is not a registry or database, but a simple file at the root of the repository, in public/ (at the root for TypeScript, CSS and so on).

public/gameConfig.json

| { 	"type": "ghr.GameConfiguration", 	"gameDirectory": "ghr/", 	"gameManifest": "ghr/index.json" } |
| :---- |

## Game asset system {#game-asset-system}

### Introduction {#introduction-1}

Repairman relies on a content system to load its assets and updates. The system is conceptually simple, but I can’t comment on the actual implementation.

### Game manifest {#game-manifest}

The game manifest specifies vital options, which the system relies on. It can mainly be used to customize the location of content storage.

public/ghr/index.json

| { 	"type": "samsoft.ghr.Game", 	"id": "samsoft.ghr.game", 	"name": "Repairman", 	"description": "A comprehensive simulator.", 	"author": "Samsoft", 	"contentDirectory": "content/", 	"contentManifest": "content/index.json" } |
| :---- |

### Game content manifest {#game-content-manifest}

A game content manifest tells the game which content packages exist.

An example game content manifest

| { 	"type": "ghr.GameContent", 	"contentDirectories": \[ 		"ghr.content/", 		"dev.a/", 		"dev.b/", 		"dev.c/", 		"devb.a/" 	\], 	"contentDirectoryVersionedContentFile": "index.json" } |
| :---- |

The manifest above lists five packages, the first of them being the built-in content package.

### Versioned content manifest {#versioned-content-manifest}

A versioned content manifest tells the game which versions of a certain package exist inside its directory.

An example versioned content manifest

| { 	"type": "samsoft.ghr.VersionedContent", 	"contentVersionDirectories": \[ 		"1.0.0/", 		"1.0.1/" 	\] } |
| :---- |

The manifest above lists two versions of a package. The earliest versions are loaded first, then the later versions. Here, 1.0.0 is loaded before 1.0.1, because the version is smaller.

# Content Packages {#content-packages}

## Introduction {#introduction-2}

Content packages are a way to introduce new content to the game, as well as a way to replace or remove old content. Removal of old content is done via shadowing, but the content is explicitly shadowed with a blank definition that cannot be used meaningfully by the game.

Content packages belong in the directory public/ghr/content/. Within that directory, your package should be categorized by its ID and its version

Example content package directory: public/ghr/content/author.package/1.0.0/.

## Package kinds {#package-kinds}

### Add-on packages {#add-on-packages}

This is the most common type of package, denoted by the kind field in the package manifest being set to addon. These are “additive packages”.

Add-on packages can add new content or shadow existing content.

### Replacer packages {#replacer-packages}

Packages with their manifest’s kind field set to replace do not “add new content” or “shadow existing content”, instead, they entirely shadow the previous content package, forcing the items and ONLY the items of the current package into the game’s view. This is ID-specific, not version-specific. Newer versions load later, shadowing existing content. These are “cumulative packages”.

## Manifest file {#manifest-file}

index.json: Defines critical properties of the content package, such as its type, ID, name, description, author, *version* and file dependencies. Below is an example index JSON file:

Example index.json

| { 	"type": "samsoft.ghr.Content", 	"id": "author.miscContent", 	"name": "Content Package", 	"description": "Contains content.", 	"author": "Author", 	"version": "1.0", 	"contentFiles": \[ 		"checksums.json" 	\] } |
| :---- |

## Checksum file {#checksum-file}

A checksum file lists file checksums using a basic schema, mapping normalized file paths to CRC32 lowercase hexadecimal checksums. The checksums are computed from the files’ contents. Below you’ll find an example definition:

Example checksums.json, provided the file is referenced as content in the content package manifest.

| { 	"type": "samsoft.ghr.ChecksumCollection", 	"checksums": { 		"a/useful/file.txt": "ac5f5076" 	} } |
| :---- |

## Legacy packages {#legacy-packages}

### Deprecated files {#deprecated-files}

manifest.json: Supported as a legacy alternative for a content package’s index.json, however, the file has been deprecated. New content packages should *not* include this file, instead, they should use index.json.

Not to mention, these files do not even comply with the modern schema format, where type is a reserved field\! What an atrocity\!

Example manifest.json

| { 	"id": "samsoft.ghr\_studio\_export", 	"type": "addon", 	"textureList": "textures/list.json", 	"materialList": "materials/list.json", 	"meshList": "meshes/list.json", 	"audioList": "audio/list.json", 	"partList": "parts/list.json", 	"missionList": "missions/list.json", 	"mapList": "maps/list.json", 	"routineList": "routines/list.json", 	"checksums": "checksums.json" } |
| :---- |

## Content upgrade {#content-upgrade}

### Introduction {#introduction-3}

Upon a *content upgrade*, introduce an add-on content pack inside the content directory, under the correct version. Modifying the current or older already released content packages for a quick fix is **prohibited**. When the content changes, the changes must be introduced to a new content package with an incremented version.

### Version change basis {#version-change-basis}

When introducing a new content package with changed items, you must carefully choose how to increment the version number.

Versions use the format *major*.*minor*.*patch*.

When the changes are minor, with only slight modifications to existing content, small additions or removal or replacement of broken content, the *patch* version should be incremented.

When the changes are moderate, with several notable modifications or multiple additions, the *minor* version should be incremented.

When the changes are large or ground-breaking, so to say, with numerous modifications and/or large additions, the *major* version should be incremented.

The next larger version part must be incremented instead of the current target, when incrementing the current version part would change its value to be equal to or greater than 100 (one hundred). As an example, if we were at version 1.8.99, and we were only implementing minor changes, the updated version must be 1.9.0, not 1.8.100, regardless of patch size.

If the changes are only minor, and the target version is a large change (e.g. *minor* or *major*) it is encouraged to take your time implementing larger changes and adding new parts, for example, to not deliver something small with a “big” title. Delivering a tiny file modification with a major update, e.g. 1.99.99 → 2.0.0, would be highly disappointing. When such a version change would occur, deliver more, *please*.

Begin making the changes into a correctly versioned directory, then changing the current version in the content manifest file once changes are completed, yet include it in the content array to load it.

### Example scenario {#example-scenario}

The current content version is 1.8.99, but we’ve spotted a large issue in one content file. What do we do?

First, we create the target directory for the updated content. We won’t name it 1.8.100, as that’s not permitted. Instead, we’ll name it 1.9.0. You might see the problem. We are only shipping a minor patch, yet the *minor* version is changing by one\!

The solution is to waste more time on this update than originally intended. Come up with new content, even if simple and/or pitiful. A large quantity of small content is also just fine.

We have the directory public/ghr/content/i.my\_pack/1.9.0/ created. To get the game to load our changes while we’re working on them, we’ll update relevant files like this:

public/ghr/content/i.my\_pack/index.json

| { 	"type": "samsoft.ghr.VersionedContent", 	"contentDirectories": \[ 		"1.6.0/", 		"1.7.0/", 		"1.8.0/", 		"1.8.99/", 		"1.9.0/" 	\], 	"contentDirectoryManifest": "index.json" } |
| :---- |

As you can see, we added 1.9.0/ to the end of the content array, which will force the game to load the changes.

# Scripts and their associated files {#scripts-and-their-associated-files}

* scripts/build/configuration.json, which contains the build configuration.

Example scripts/build/configuration.json

| { 	"targetVersion": "1.0", 	"patchNotes": "..." } |
| :---- |

The configuration above defines the version, which the build script will use to its advantage. If a build is attempted multiple times with the same version, the build index is increased.

* scripts/build.mts, which is used to build the script, adds content to the main content directory in the form of a new “package” directory, appending it to the game content manifest and setting the associated directory as the current one.

Example scripts/build/log.json

| { 	"previousBuilds": \[ 		{ 			"targetVersion": "1.0", 			"patchNotes": "...", 			"builds": \[ 				{ 					"buildIndex": 0, 					"buildTime": "..." 				} 			\] 		} 	\] } |
| :---- |

# Instructions for major updates {#instructions-for-major-updates}

When GHR is updated, follow these steps:

1. Ensure scripts/build/configuration.json’s targetVersion field is set to the target version (iteration) number. For rebuilds after quick patches, the target version number inside the build configuration file should not be altered. Instead, the script will increment the build index and set the build time stamp automatically in the resulting manifest (located at public/ghr/manifest.json).

2. Run scripts/build.mts using node. If the build fails, fix the issue and try running the script again.

3. Verify/test the built application, and tweak & rebuild if problems arise.

[^1]:  Formerly known as *Grandma House Repairman (GHR)*.