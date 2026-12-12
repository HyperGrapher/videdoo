# 10. What students see and do on other platforms

> Research note from December 12, 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins. Everything here is a suggestion; nothing in the plan has been changed.

The question: on comparable platforms, can students draw on a whiteboard, edit shared documents or notes, chat, share their screen or files, and see vocabulary, homework, recordings and progress? How is the student side laid out before, during and after a lesson, and how is it built?

Sources are official help centres and product pages, read on December 11–12, 2026, unless marked otherwise. Help pages change often. Anything I couldn't confirm is marked **[unverified]**.

## Short answer

- **Students write on the whiteboard almost everywhere.** italki, Preply, Verbling, Lessonspace, BitPaper, Zoom and the Meet add-ons all let both sides draw. Preply and Lessonspace put it behind a teacher switch. Zoom-based platforms (Lingoda, Outschool) inherit Zoom's rule: participants can annotate unless the host turns it off. Cambly is the one big exception: no drawing board is documented, only a shared text editor.
- **A shared text space that both sides type into is standard.** Preply Canvas, Verbling Textpad, Cambly's text editor and Lessonspace document tabs. Preply also keeps a separate tutor-written lesson report with a private tutor tab.
- **The space usually lives across lessons.** Preply Canvas and Verbling Workspace are per teacher–student pair and open between lessons. That is what videdoo's notebook already does.
- **The real difference is after the lesson.** Cambly gives the student the video, a searchable transcript, corrections, speaking stats, the slides and the chat's vocabulary linked to points in the video. Preply and italki give notes, flashcards and AI summaries from audio. Only Cambly (and Lessonspace's replay) gives students a full video recording.
- **Boards are mostly desktop-only.** Preply says its whiteboard doesn't work in the mobile app.

## Comparison

"Both" means teacher and student can do it. Blank means the source didn't say.

| Platform | Classroom | Student draws on board | Shared text doc | Chat / files | Student screen share | Vocabulary | Homework | After the lesson |
|---|---|---|---|---|---|---|---|---|
| **italki** | Built-in (browser + app); Zoom etc. also allowed | Yes, both write, draw and annotate, upload files and annotate together | No shared doc found; **private** notes per lesson | Chat; file upload onto board | Yes ("with your teacher or student") | AI vocabulary lists in italki Plus | Not found | Board work downloadable; audio recording (both opt in, web only) feeds AI notes and summary |
| **Preply** | Built-in (browser + app) | Yes, collaborative; **tutor turns the board on**; desktop only | **Canvas**: both edit, pages, tables, images; open before, during, after; no export | Chat with files, saved; files collect in Materials | Yes, desktop Chrome/Safari, one sharer at a time | Flashcards (EN/FR/ES) pushed from chat with "Word = Definition" | In the tutor's Notes (shared area) | Notes summary per lesson; boards auto-saved by lesson date and downloadable (one student guide says students can't open the board afterwards); Lesson Insights (AI); speaking tracker |
| **Cambly** | Built-in | No drawing board documented; whiteboard sidebar has a timer | Text editor both edit, **not saved** | Chat with links and pasted text | Tutor yes; student not stated | Tutor's chat words appear in lesson review | Not found | **Lesson review**: video, transcript, corrections, speaking stats, slides, vocabulary linked to the video |
| **Verbling** | Built-in (Verbling Video) | Yes, on uploaded documents, plus a blank Canvas | **Textpad**: both edit live, saved to Workspace | Chat with written corrections; audio/video snippets | Teacher yes (Chrome extension); student not stated | Vocabulary decks in Workspace | Workspace holds homework | Workspace: files, Textpads, homework, lesson plans, during and between lessons |
| **Lingoda** | Zoom (Lingoda's licence), group classes | Not stated (Zoom default allows annotation) | No | Zoom chat | Zoom | In class materials | Downloadable exercises, quiz after class | Materials downloadable before and after; CEFR certificates |
| **AmazingTalker** | **[unverified]** conflicting sources | **[unverified]** | | | | | | |
| **Outschool** | Zoom, group classes for kids | Learners annotate shared screens unless the host disables it | No | Zoom chat; host can limit it | Not stated | | | Zoom recording per Outschool's policy |
| **Lessonspace** | Embeddable classroom (used by Dojo Tutor) | Yes once the tutor gives **Edit** permission; object locks; "Leading Mode" | Document tabs, code tabs, equation editor | Chat, uploads, resource library | Yes | | | Whole-session **replay including the board**; Spaces persist |
| **BitPaper** | Whiteboard-first, with built-in calls | Yes, multiple participants draw | No | Chat | Yes | | | Permanent URL per board, auto-saved, PDF export |
| **Whiteboard.fi** | Board only, for classes | Each student has a **private board** the teacher sees | No | | | | | Teacher library; permanent rooms |
| **Miro** (as used by tutors) | External board shared by link | Depends on link role: editor, commenter or viewer | Sticky notes and text on the board | Comments | n/a | | | Board persists in the tutor's account |
| **Zoom Whiteboard** | Inside Zoom meetings | "Collaborating" mode gives edit access; "Presenting" view only | No | Zoom chat | Zoom | | | Host owns the board; can keep access for participants afterwards |
| **Google Meet** | Jamboard wound down in late 2024 | Via FigJam, Lucidspark or Miro add-ons inside the call | Docs alongside | Meet chat | Meet | | | Board lives in the add-on |

## Per platform

### italki

- **Before:** "Enter Classroom" from the lesson detail page or dashboard; a setup page tests mic, camera and speakers. The student picks the italki Classroom when booking; teachers can also run lessons on Zoom and others, a choice videdoo has ruled out (decision L1).
- **During:** video in side-by-side or speaker view with a movable picture-in-picture; screen share with audio for both sides; a whiteboard where both "write, draw and annotate lesson materials... in real time", with uploaded files to annotate together; chat; reactions; lesson timer; **private** rich-text notes saved per lesson.
- **After:** board work can be downloaded. Audio recording needs both sides' consent and runs in the web version only; italki may use the transcript "to generate notes and a summary of the lesson". italki Plus adds vocabulary lists and exercises from each lesson (italki's own comparison blog).
- **How it's built:** browser classroom, no download, minimum Chrome/Edge 116, Firefox 76, Safari 16; the same classroom inside the mobile app. Sync approach not published.
- Sources: [product page](https://www.italki.com/en/italki-classroom), [help article](https://support.italki.com/hc/en-us/articles/54678916281113), [audio recording](https://support.italki.com/hc/en-us/articles/29759239845657-Audio-recording-in-italki-Classroom), [italki vs AmazingTalker blog](https://www.italki.com/en/blog/italki-vs-amazingtalker).
- **[unverified]:** whether the teacher can stop the student drawing; whether there is any notes space both can edit.

### Preply (Preply Classroom)

The most complete student side of the group, and the closest to videdoo's plan.

- **Before:** "Join lesson" from My lessons or Home, or "Enter classroom" from the chat with the tutor; a lobby to check audio and video; links also in calendar events, emails and push/SMS. Desktop recommended.
- **During:** a bottom bar with **Chat**, **Vocabulary**, **Notes** and **More**; mute and camera buttons. Layouts: spotlight or grid; while sharing, corner or sidebar tiles, or a floating video window. Chat sends files and images and is saved; files sent in chat collect in **Materials**. Screen share from desktop Chrome or Safari, one person at a time.
- **Whiteboard:** desktop only (not in the app). The tutor decides when to turn it on. Tools: pencil, shapes, text, eraser, laser pointer, "broom" to clear, undo/redo, zoom, several boards. Upload images, video, audio, Word, PDF and PowerPoint up to 128 MB; draw on images, documents and presentations. Apps menu with a timer, YouTube, a Quill rich-text notebook and embedded Google Docs, Sheets and Slides. Auto-saved by lesson date; download the board as JPEG or documents with annotations. Preply replaced its old whiteboard on January 30, 2026, and the old content is gone.
- **Canvas** (language tutors): a shared writing space per tutor–student pair, "All the functions below are available for students, too". Pages, headings, lists, highlights, tables and images; auto-saved; open before, during and after lessons; the student opens it from the chat between lessons. No export. An AI assistant makes exercises for the tutor.
- **Notes:** a lesson report the tutor fills in: shared area (homework, objectives, materials, new vocabulary, error correction, next-lesson objectives) and a **private tutor tab** the student never sees. The next-lesson objective carries into the next lesson. Students read past notes under Learn > Notes.
- **After:** auto-confirm 15 minutes after the end; flashcards with pronunciation and examples (English, French, Spanish) built from words the tutor pushes from chat; Lesson Insights (AI summaries, speaking time, key vocabulary); speaking tracker.
- **How it's built:** built-in boards and editors; Google Docs and YouTube are embeds; the notebook uses Quill. Sync approach not published.
- Sources: [student guide](https://help.preply.com/en/articles/4182666-preply-classroom-a-student's-guide), [tutor guide](https://help.preply.com/en/articles/4182374-preply-classroom-features-for-tutors-a-complete-guide), [whiteboard](https://help.preply.com/en/articles/8966114-preply-whiteboard), [Canvas](https://help.preply.com/en/articles/13399431-preply-canvas-your-workspace-for-focused-and-collaborative-teaching), [Notes](https://help.preply.com/en/articles/5962694-notes-tool).
- **Conflict:** the student guide says students can't open the whiteboard after the lesson, while the whiteboard article says sessions are saved by lesson date and downloadable. Possibly tutor-only access afterwards **[unverified]**.

### Cambly

- **During:** tutor opens Cambly course materials (slides) from a "Lesson materials" panel, shares the screen, sends links and Library articles; students send text and links (on computers, paragraphs or a shared-document link). A **text editor** both can edit, filled from transcripts of the student's speaking quizzes, but **not saved**. A whiteboard sidebar holds a countdown timer; no drawing tools are documented. A red dot shows recording.
- **After:** **Lesson review** under Progress > Lesson History: the video recording, speaking statistics, written corrections, a **searchable transcript** that jumps to the moment a word came up, the course slides used, and the chat's new words, each linked to its point in the video.
- Sources: [during a lesson (tutor)](https://support.cambly.com/hc/en-us/articles/360050467651-During-a-Lesson), [lesson review](https://studentsupport.cambly.com/hc/articles/4418094099597-Lesson-review), [courses](https://studentsupport.cambly.com/hc/en-us/articles/360040323232-Cambly-Courses).
- **[unverified]:** student screen share; any drawing whiteboard; the student's in-lesson layout.

### Verbling

- **During:** Verbling Video, its own one-on-one video system. Whiteboard: type or draw over an uploaded document, and "your student sees your markings in real time and can add their own". Canvas: a blank collaborative page for drawing, text and images. **Textpad**: a Google-Docs-like editor both edit live. Teachers correct written chat messages in place and send audio/video snippets. Screen share needs an extension on Chrome.
- **Between lessons:** **Workspace** gathers files, homework, lesson plans, Textpads, Library materials, Drive/Dropbox files, YouTube links and vocabulary decks, used in lessons or alone.
- Sources: [teacher tools](https://support.verbling.com/hc/en-us/articles/360007885438-What-teacher-tools-are-available-on-Verbling), [Textpad](https://support.verbling.com/hc/en-us/articles/360007885318-What-is-Verbling-Textpad), [Video & Workspace](https://www.verbling.com/articles/post/verbling-video-and-workspace).
- **[unverified]:** full lesson recordings; whether boards stay available after the lesson (Textpads do).

### Lingoda

Group classes on Zoom under Lingoda's licence. Students download class materials before class to prepare, use them in class and keep them afterwards; a quiz follows each class; exercises for English and A1 German; a CEFR certificate per completed level. Annotation and recordings aren't covered on the FAQ. Source: [FAQ](https://www.lingoda.com/en/faq/).

### AmazingTalker

**[unverified], conflicting.** italki's comparison blog says AmazingTalker "does not have a built-in classroom" and lessons run in external apps ([italki blog](https://www.italki.com/en/blog/italki-vs-amazingtalker), a competitor's page). A search-result snippet of a Threads post, apparently by AmazingTalker staff (I only saw the snippet, not the post), says most classes run in "Zoom classrooms, which are provided and managed by AmazingTalker", with recordings that can be disabled ([Threads](https://www.threads.com/@abnerchao0626/post/DUHe_gvD6SF/most-classes-on-amazing-talker-are-conducted-through-our-zoom-classrooms-which)). I couldn't reach an AmazingTalker help page that settles it. Either way it doesn't build its own student classroom.

### Outschool

Group classes for kids on Zoom, started from the section's Classroom tab. Learners mute, raise hands, chat (the host can limit chat to the host or turn it off) and **annotate shared screens with the same tools as the host unless the host disables it**; breakout rooms; Focus mode. Sources: [teaching on Zoom](https://support.outschool.com/en/articles/16400-teaching-live-classes-with-zoom), [Zoom features for teachers](https://support.outschool.com/en/articles/2334575-zoom-features-for-teachers).

### Lessonspace

A classroom other tutoring companies embed (Dojo Tutor moved to it). Infinite board with pens, shapes, text, equations, PDF import (one board per page), library resources and camera snapshots. **Students need Edit permission**, turned on from the crown icon; "Leading Mode" makes participants follow the tutor's view; objects can be locked (worksheets, answer keys). Document tabs, code tabs and a LaTeX equation editor. Every action can be **recorded and replayed**, including the board, and students can review recordings. White-label iframe embedding, a JSON API and webhooks; WebRTC for audio and video; board sync mechanism not published. Sources: [features](https://www.thelessonspace.com/features), [whiteboard tools](https://help.thelessonspace.com/en/articles/15655189-whiteboard-tools), [Dojo Tutor](https://tutor-help.classdojo.com/hc/en-us/articles/42367960660877--Introducing-Our-New-Virtual-Classroom).

### BitPaper

A browser whiteboard first: each "paper" has a permanent URL and saves automatically; drag in PDFs and images; export to PDF; several participants write at once in real time. Audio, video, chat and screen share come from the Vonage Video API. Student permissions aren't documented **[unverified]**. Sources: [features](https://bitpaper.io/features), [Vonage case study](https://www.vonage.com/resources/customers/bitpaper/).

### Whiteboard.fi

Built for classes: each student gets a private board only the teacher sees, and the teacher's board is visible to all; the teacher can push an image to every board and watch answers live. Less relevant to one-on-one, but the "student answers on their own page, teacher watches" idea is useful for exercises. Source: [Kahoot product page](https://kahoot.com/schools/whiteboard-fi/).

### Miro

Tutors share a board link; the link sets the role: **Can edit**, **Can comment** or **Can view**. Used alongside a video call, so it's exactly the outside tool decision L1 wants to replace. Source: [board access rights](https://help.miro.com/hc/en-us/articles/360017572194-Board-access-rights).

### Zoom Whiteboard

Opened inside a meeting either in **Collaborating** mode (participants edit) or **Presenting** mode (view only); hosts control who can create boards; boards made in a meeting belong to the host, who can let participants keep access afterwards. Source: [Zoom support](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0058148).

### Google Meet

Google wound down Jamboard in late 2024 and points to **FigJam, Lucidspark and Miro**, launched inside the call from the Workspace Marketplace; in 2026 the add-ons reached Meet room hardware. Sources: [Jamboard announcement](https://workspace.google.com/blog/product-announcements/next-phase-digital-whiteboarding), [2026 update](https://workspaceupdates.googleblog.com/2026/05/whiteboarding-add-ons-meet-hardware-android.html).

## How the student UI is laid out

| Stage | Common pattern | Best example |
|---|---|---|
| Before | Join button on the lesson page that lights up near the start; a lobby with device check; links in reminders | Preply: lobby + links in calendar, email, push |
| During | Video (spotlight or side by side), a tool bar or bottom bar with Chat, Notes/Vocabulary, Board; the board or shared screen takes the main area and video shrinks to tiles or a floating window | Preply's bottom bar; italki's side-by-side / speaker switch |
| Between | A per-pair space with notes, files and homework reachable from the chat | Preply Canvas, Verbling Workspace |
| After | Lesson page with notes, vocabulary and, on some, recording, transcript and AI summary | Cambly lesson review (everything linked to the video) |

## How it's built (what's knowable)

- Every marketplace with its own classroom builds the board itself; none says which library. Third-party pieces show up as **embeds** (Google Docs/Sheets/Slides, YouTube in Preply) or as the **video layer** (Vonage under BitPaper).
- Lessonspace sells the opposite model: an embeddable classroom (iframe + API) that a tutoring company drops into its site.
- None of them publishes its sync approach. The visible behaviour is "auto-saved, open before and after", which means server-side state (as videdoo's Convex prosemirror-sync plan does), not peer-only sync.
- If videdoo later wants a full saved board (shapes, text boxes, infinite canvas): Excalidraw is MIT-licensed and embeddable ([GitHub](https://github.com/excalidraw/excalidraw/)); the tldraw SDK needs a commercial licence for production, priced through sales ([pricing](https://tldraw.dev/pricing)). Neither is needed for the v1 suggestion below.

## What this means for videdoo

### Student editing of the shared notebook: already in v1

No change needed. Decision 9 already makes the **lesson notes** a live document both sides type into, and decision L2 makes the **notebook** per teacher–student pair "editable by both, open in every lesson and outside lessons" ([plan/05](../plan/05-call-and-studio.md#notebook-across-lessons), milestone M8). That matches Preply's split (tutor lesson report + shared Canvas) and Verbling's Textpad + Workspace, and it's ahead of Cambly, whose editor isn't saved.

Small additions worth considering, all cheap with prosemirror-sync:

1. **A private teacher tab** in the notebook (Preply has one: birthdays, topics to avoid, goals). A third document per pair, teacher-only.
2. **A "Next lesson" line** at the top of the notebook that the teacher fills at the end and both see at the next lesson start (Preply's next-lesson objective).
3. **Homework items the student ticks off**, already possible with the planned checklist; worth stating in the template that the student ticks, the teacher checks.

### Two-way whiteboard: I suggest a small version in v1

Every comparable classroom lets students write on the board, and the ones that limit it do so with a teacher switch rather than a flat no. For language lessons the main uses are gap-fill worksheets, circling or matching answers, and practising scripts by hand (Arabic, Chinese, Japanese, Korean, Cyrillic), which typing in the notes doesn't cover. Without it, teachers who want this will share Miro on screen, where the student still can't draw, or move parts of the lesson elsewhere, which decision L1 is meant to prevent.

videdoo's design already makes a limited version cheap:

- The student page **already renders slides and board pages itself** with pdf.js and draws the teacher's strokes on top ([plan/05](../plan/05-call-and-studio.md#data-channel-protocol)). Student input goes on that same layer.
- The data channel is two-way. Student strokes can use the same `stroke.begin/points/end` messages with an `author: "student"` field.
- The teacher studio draws the student's strokes into the program feed, so **they're in the recording** like the teacher's, and nothing new is stored (still no stroke data after the lesson).

Suggested shape (teacher-gated like Preply and Lessonspace):

| Item | Suggestion |
|---|---|
| Switch | "Let student draw" in the studio, off by default, sent in the `state` message; shown to the student as a pen button that appears when allowed |
| Where | Slides, board pages and uploaded images only. Not on screen share (the student only has video of it) |
| Tools | Pen, highlighter, eraser of own strokes; one fixed student colour so the teacher can tell them apart |
| Teacher control | Clear page clears both; turning the switch off keeps the strokes but stops new ones |
| Devices | Desktop browser and tablet browser; hidden on phones, like Preply's desktop-only board |
| Still later | Saved boards, board downloads, an infinite canvas with shapes and text boxes, student screen share |

This reverses the row "Student draws on slides: No" under decision 9, so it's Burak's call. The cost is roughly one input layer on the student page, one protocol field, one toggle and a second stroke colour in the compositor, so it fits inside milestone M7 rather than needing its own milestone.

### Other suggestions, from the post-lesson comparison

- **Link the saved chat to the recording.** Store each chat message's time offset from the recording start and make it clickable on the lesson page, as Cambly does with vocabulary. Small change, big help when reviewing.
- **One lesson page** with recording, notes, saved chat and the decks used (Cambly shows the slides used). The plan already puts notes, chat and recording on `/lesson/:id`; adding the deck list is a query.
- **Push to flashcards later.** Preply's "Word = Definition" in chat becoming flashcards fits decision L5's later flashcards, built from the notebook's Vocabulary table.

### Plan changes if Burak agrees

> Burak said yes on December 12, 2026. The student pen is now decision S1 in [decisions.md](../decisions.md#student-pen-december-12-2026) and in [plan/05](../plan/05-call-and-studio.md#student-pen) and milestone M7. The notebook extras below are still only suggestions.

- `decisions.md`: change the "Student draws on slides" row to "Yes, when the teacher allows it (v1, slides/boards/images)"; leave saved boards in L4's "later".
- `plan/05`: `stroke.*` from "teacher" to "both" with an `author` field; add `studentPen` to `state`; a paragraph under Whiteboard pages and the Student room.
- `plan/09` M7: add the student pen, with a Playwright check that student strokes reach the studio and appear in the program feed.
- `research/08`: resolve "Student can annotate on slides: decide".
- `plan/11`: narrow the two-way whiteboard item to saved boards and downloads.
- Optional: the notebook's private teacher tab and "Next lesson" line in plan/05 and M8.

## Not found

italki's exact whiteboard permissions and any shared notes; whether Preply students can reopen boards after the lesson; Cambly's student layout, student screen share and any drawing board; Verbling full recordings and board persistence; AmazingTalker's classroom (sources conflict); Lingoda annotation and recordings; BitPaper permissions; how any of these sync board state.
