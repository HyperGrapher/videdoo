import type { Id } from '@videdoo/backend/dataModel';
import { useCallStore } from '@videdoo/media';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@videdoo/ui/components/ui/tabs';
import { LessonNotesPanel, NotebookPanel, useAddToNotebook } from './notes/notes-panels';
import { RoomView } from './call-room';
import { ChatPanel } from './chat/chat-panel';
import { useLessonChat } from './chat/use-lesson-chat';
import { useChatUnread } from './chat/use-unread';
import { InkToolbar } from './slides/ink-toolbar';
import { SlideView } from './slides/slide-view';
import { useRoomSlides } from './slides/use-room-slides';
import { useStudentPen } from './slides/use-student-pen';
import { DiskSpaceNotice } from './studio/recording-status';
import { ProgramCanvas } from './studio/program-canvas';
import { SlidePanel } from './studio/slide-panel';
import { StudioControls } from './studio/studio-controls';
import { useStudio } from './studio/use-studio';
import { useRecordingUnsupported } from './host';
import { useLessonCall } from './use-lesson-call';
import { useWideScreen } from './use-wide-screen';
import { VideoTile } from './video-tile';

/** The call page for one lesson: the room for the student, the studio for the teacher. */
export function CallRoom({
  lessonId,
  side,
}: {
  lessonId: Id<'lessons'>;
  side: 'student' | 'teacher';
}) {
  return side === 'teacher' ? (
    <TeacherRoom lessonId={lessonId} />
  ) : (
    <StudentRoom lessonId={lessonId} />
  );
}

function useChannel(call: ReturnType<typeof useLessonCall>) {
  const { subscribe, send } = call;
  return useMemo(() => ({ subscribe, send }), [subscribe, send]);
}

function TeacherRoom({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t } = useTranslation('common');
  const call = useLessonCall(lessonId);
  const studio = useStudio(call, lessonId, call.room?.selfName ?? '');
  const chat = useLessonChat(lessonId, 'teacher', useChannel(call));
  const notebook = useAddToNotebook(lessonId);
  const { compositor } = studio;
  const panel = useChatUnread(chat.items, 'slides');
  const recordingUnsupported = useRecordingUnsupported();

  return (
    <RoomView
      lessonId={lessonId}
      side="teacher"
      call={call}
      prepareJoin={studio.start}
      onJoinFailed={studio.stop}
      joinNotice={<DiskSpaceNotice />}
      joinBlocked={recordingUnsupported}
      stage={(remote) =>
        compositor ? (
          <div className="flex flex-col gap-3">
            <ProgramCanvas
              compositor={compositor}
              label={t('call.studio.program')}
              drawing={studio.drawingSurface && Boolean(studio.open)}
              onPointer={studio.onProgramPointer}
            />
            <div className="flex flex-wrap items-start gap-3">
              <div className="w-44 shrink-0">
                <p className="mb-1 text-xs text-muted-foreground">
                  {t('call.studio.studentCamera')}
                </p>
                {remote('aspect-video w-full')}
              </div>
              <div className="min-w-0 flex-1">
                <StudioControls studio={studio} />
              </div>
            </div>
          </div>
        ) : (
          remote('aspect-video w-full')
        )
      }
      sidebar={
        call.joined ? (
          <Tabs value={panel.tab} onValueChange={panel.onTabChange}>
            <TabsList aria-label={t('call.studio.tabs.label')}>
              <TabsTrigger value="slides" data-testid="tab-slides">
                {t('call.studio.tabs.slides')}
              </TabsTrigger>
              <TabsTrigger value="notes" data-testid="tab-notes">
                {t('call.studio.tabs.notes')}
              </TabsTrigger>
              <TabsTrigger value="notebook" data-testid="tab-notebook">
                {t('call.studio.tabs.notebook')}
              </TabsTrigger>
              <TabsTrigger value="chat" data-testid="tab-chat">
                {t('call.studio.tabs.chat')}
                {panel.unread > 0 ? (
                  <>
                    <span
                      aria-hidden="true"
                      data-testid="chat-unread"
                      className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-foreground"
                    >
                      {panel.unread}
                    </span>
                    <span className="sr-only">
                      , {t('call.tabs.unread', { count: panel.unread })}
                    </span>
                  </>
                ) : null}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="slides">
              <SlidePanel studio={studio} />
            </TabsContent>
            <TabsContent value="notes">
              <LessonNotesPanel lessonId={lessonId} />
            </TabsContent>
            <TabsContent value="notebook">
              <NotebookPanel lessonId={lessonId} />
            </TabsContent>
            <TabsContent value="chat">
              <ChatPanel
                items={chat.items}
                onSend={chat.send}
                notice={chat.notice}
                otherName={call.room?.otherName ?? ''}
                onAddToNotebook={notebook.addText}
                notebookStatus={notebook.status}
              />
            </TabsContent>
          </Tabs>
        ) : null
      }
    />
  );
}

function StudentRoom({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t } = useTranslation('common');
  const call = useLessonCall(lessonId);
  const channel = useChannel(call);
  const slides = useRoomSlides(call, lessonId);
  const chat = useLessonChat(lessonId, 'student', channel);
  const notebook = useAddToNotebook(lessonId);
  const panel = useChatUnread(chat.items, 'notes');
  const layout = useCallStore((s) => s.layout);
  const screenShare = useCallStore((s) => s.screenShare);
  const studentPen = useCallStore((s) => s.studentPen);
  const wide = useWideScreen();
  const { open, view, ink } = slides;
  const pen = useStudentPen({
    page: open?.page ?? null,
    apply: ink.apply,
    send: call.send,
  });

  // The slide is the main picture in these layouts (the studio decides; the room follows `state`).
  const slideVisible =
    open !== null && !screenShare && (layout === 'slides_face' || layout === 'side_by_side');
  const penOn = slideVisible && studentPen && wide;

  return (
    <RoomView
      lessonId={lessonId}
      side="student"
      call={call}
      stage={(remote) => (
        <div className="flex flex-col gap-3">
          {slideVisible ? (
            <SlideView
              bitmap={view.bitmap}
              aspect={view.aspect}
              board={ink.board}
              version={ink.version}
              label={t('call.slides.page', { page: open.page, count: open.pageCount })}
              drawing={penOn}
              onPointer={pen.onPointer}
              testId="student-slide"
              className="w-full rounded-2xl border bg-white"
            />
          ) : null}
          {slideVisible && view.failed ? (
            <p role="alert" className="text-sm text-destructive">
              {t('call.slides.failed')}
            </p>
          ) : null}
          <div className={slideVisible ? 'flex items-end gap-3' : 'relative'}>
            {remote(slideVisible ? 'aspect-video w-48 shrink-0' : 'aspect-video w-full')}
            <VideoTile
              stream={call.localStream}
              label={t('call.selfView')}
              muted
              mirrored={!call.sharing}
              testId="self-video"
              className={
                slideVisible
                  ? 'aspect-video w-32 border'
                  : 'absolute right-3 bottom-3 aspect-video w-32 border shadow-sm md:w-48'
              }
            />
          </div>
          {penOn ? (
            <>
              <output className="block text-xs text-muted-foreground" data-testid="pen-allowed">
                {t('call.studentPen.allowed')}
              </output>
              <InkToolbar
                author="student"
                value={pen.ink}
                onChange={pen.setInk}
                onUndo={pen.undo}
              />
            </>
          ) : null}
        </div>
      )}
      sidebar={
        call.joined ? (
          <Tabs value={panel.tab} onValueChange={panel.onTabChange}>
            <TabsList aria-label={t('call.studio.tabs.label')}>
              <TabsTrigger value="notes" data-testid="tab-notes">
                {t('call.studio.tabs.notes')}
              </TabsTrigger>
              <TabsTrigger value="notebook" data-testid="tab-notebook">
                {t('call.studio.tabs.notebook')}
              </TabsTrigger>
              <TabsTrigger value="chat" data-testid="tab-chat">
                {t('call.studio.tabs.chat')}
                {panel.unread > 0 ? (
                  <>
                    <span
                      aria-hidden="true"
                      data-testid="chat-unread"
                      className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-foreground"
                    >
                      {panel.unread}
                    </span>
                    <span className="sr-only">
                      , {t('call.tabs.unread', { count: panel.unread })}
                    </span>
                  </>
                ) : null}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="notes">
              <LessonNotesPanel lessonId={lessonId} />
            </TabsContent>
            <TabsContent value="notebook">
              <NotebookPanel lessonId={lessonId} />
            </TabsContent>
            <TabsContent value="chat">
              <ChatPanel
                items={chat.items}
                onSend={chat.send}
                notice={chat.notice}
                otherName={call.room?.otherName ?? ''}
                onAddToNotebook={notebook.addText}
                notebookStatus={notebook.status}
              />
            </TabsContent>
          </Tabs>
        ) : null
      }
    />
  );
}
