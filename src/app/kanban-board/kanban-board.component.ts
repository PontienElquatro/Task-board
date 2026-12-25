import { Component, inject, ChangeDetectionStrategy, ChangeDetectorRef, signal, computed, HostListener, afterNextRender, Injector } from '@angular/core';
import { GettingStartedComponent } from '../shared/getting-started.component';
import { IconComponent } from '../shared/icon.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TaskService } from '../services/task.service';
import { Task, Status } from '../models';
import { TaskColumnComponent } from '../task-column/task-column.component';
import { TaskModalComponent } from '../task-modal/task-modal.component';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { dayKey, isOverdue } from '../models/task-utils';
import { ProjectService } from '../services/project.service';
import { STORAGE_PROVIDER } from '../providers/storage.provider';
import { effect, untracked } from '@angular/core';
import { BrandComponent } from '../shared/brand/brand.component';
import { FilterBarComponent } from '../shared/filter-bar/filter-bar.component';
import { createTaskBackup, readTaskBackup } from '../core/storage/task-backup';
import { CloudStorageProvider } from '../providers/cloud-storage.provider';
import { NewTask, NewTaskDialogComponent } from '../shared/new-task-dialog.component';
import { BulkAction, FlowBoardComponent, Horizon, QuickAdd } from '../flow/flow-board.component';
import { FocusModeComponent } from '../flow/focus-mode.component';
import { TaskDetailComponent } from '../task-detail/task-detail.component';

@Component({
  selector: 'app-kanban-board', standalone: true,
  imports: [NewTaskDialogComponent,GettingStartedComponent,IconComponent, CommonModule, FormsModule, TaskColumnComponent, TaskModalComponent, FlowBoardComponent, FocusModeComponent, TaskDetailComponent, DragDropModule, RouterLink, BrandComponent, FilterBarComponent],
  templateUrl: './kanban-board.component.html', styleUrl: './kanban-board.component.css', changeDetection: ChangeDetectionStrategy.OnPush
})
export class KanbanBoardComponent {
  activeProjectTitle(){return this.projectService.projects().find(p=>p.id===this.taskService.filterProject())?.title??'Mon tableau';}
  readonly cloud = inject(CloudStorageProvider);
  readonly taskService = inject(TaskService);
  readonly projectService = inject(ProjectService);
  private readonly storage = inject(STORAGE_PROVIDER);
  private readonly route = inject(ActivatedRoute);
  private readonly injector=inject(Injector);
  private readonly router=inject(Router);
  private readonly changeDetector=inject(ChangeDetectorRef);
  projectDraft=''; projectEditor=false; editingProjectId?:string;
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params=>{
      this.openBoard(); this.taskService.filterProject.set(params.get('project') ?? '');
      if(params.get('create')==='task')afterNextRender(()=>{
        void this.router.navigate([],{relativeTo:this.route,queryParams:{create:null},queryParamsHandling:'merge',replaceUrl:true});
        this.addTask();
        this.changeDetector.markForCheck();
      },{injector:this.injector});
      this.changeDetector.markForCheck();
    });
    if(this.storage.contextVersion) effect(()=>{this.storage.contextVersion!(); untracked(()=>{
      this.closeModal(); this.detailTask=null; this.focusing.set(false); this.projectEditor=false;
      this.taskService.filterProject.set(this.route.snapshot.queryParamMap.get('project') ?? '');
    });});
  }
  saveProject() { this.safely(()=>{const id=this.projectService.save(this.projectDraft,this.editingProjectId); this.openBoard(); this.taskService.filterProject.set(id); this.projectEditor=false; this.projectDraft=''; this.editingProjectId=undefined;}); }
  editProject(id:string) {this.editingProjectId=id; this.projectDraft=this.projectService.projects().find(p=>p.id===id)?.title ?? ''; this.projectEditor=true;}
  archiveProject(id:string) {this.safely(()=>this.projectService.archive(id));}
  readonly archiveOpen = signal(false);
  readonly importing = signal(false);
  readonly modalError = signal('');
  readonly creating = signal<{ status: Status; projectId?: string } | null>(null);
  readonly columns: { label: string; status: Status }[] = [
    { label: 'À faire', status: 'todo' }, { label: 'En cours', status: 'in-progress' }, { label: 'Terminé', status: 'done' }
  ];
  selectedTask: Task | null = null;
  detailTask: Task | null = null;
  modalMode: 'view' | 'edit' | 'delete' | 'create' = 'view';
  readonly todoTasks = this.taskService.getTasksByStatus('todo');
  readonly inProgressTasks = this.taskService.getTasksByStatus('in-progress');
  readonly doneTasks = this.taskService.getTasksByStatus('done');
  readonly inProgressCount = computed(() => this.taskService.activeTasks().filter(t => t.status === 'in-progress').length);
  readonly completed = computed(() => this.taskService.activeTasks().filter(t => t.status === 'done').length);
  readonly late = computed(() => this.taskService.activeTasks().filter(t => isOverdue(t)).length);
  readonly progress = computed(() => Math.round(this.completed() / (this.taskService.activeTasks().length || 1) * 100));
  readonly hasActiveFilters = computed(() => !!this.taskService.searchTerm().trim() || this.taskService.filterStatus() !== 'all' ||
    this.taskService.filterPriority() !== 'all' || !!this.taskService.filterTag() || this.taskService.filterDue() !== 'all' || !!this.taskService.filterProject());
  readonly dragDisabled = computed(() => this.taskService.sort() !== 'manual');
  readonly view = signal<'flow' | 'board'>(this.readView());
  readonly focusing = signal(false);
  readonly sessionFocusQueue = signal<Task[]>([]);
  readonly focusQueue = computed(() => {
    const today = dayKey(new Date());
    const rank = (task: Task) => task.dueDate && dayKey(task.dueDate) < today ? 0 : task.dueDate && dayKey(task.dueDate) === today ? 1 : 2;
    return this.taskService.activeTasks().filter(task => task.status !== 'done' &&
      (task.status === 'in-progress' || (!!task.dueDate && dayKey(task.dueDate) <= today)))
      .sort((a, b) => rank(a) - rank(b) || (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity));
  });
  readonly projectName = (id?: string) => this.projectService.projects().find(project => project.id === id)?.title ?? '';
  private readView(): 'flow' | 'board' { try { return localStorage.getItem('maat_view') === 'board' ? 'board' : 'flow'; } catch { return 'flow'; } }
  setView(view: 'flow' | 'board') { this.view.set(view); try { localStorage.setItem('maat_view', view); } catch { /* Keep this preference for the current session. */ } }
  startFocus() { const queue = this.focusQueue(); if (queue.length) { this.sessionFocusQueue.set([...queue]); this.focusing.set(true); } }
  private dateFor(horizon: Horizon): Date | undefined {
    if (horizon === 'today') return new Date(new Date().setHours(12, 0, 0, 0));
    if (horizon === 'week') { const date = new Date(); date.setDate(date.getDate() + 3); date.setHours(12, 0, 0, 0); return date; }
    return undefined;
  }
  quickAdd(item: QuickAdd) {
    const tags: string[] = [];
    let title = item.title.replace(/(^|\s)#([\p{L}\p{N}_-]{1,30})/gu, (_match, space: string, tag: string) => { tags.push(tag); return space; });
    const priority: Task['priority'] = /(^|\s)!(\s|$)/.test(title) ? 'high' : 'medium';
    title = title.replace(/(^|\s)!(\s|$)/g, ' ').replace(/\s+/g, ' ').trim() || item.title.trim();
    this.safely(() => this.taskService.addTask({ title, description: '', status: 'todo', priority, tags: [...new Set(tags)], subTasks: [], projectId: this.taskService.filterProject() || undefined, dueDate: this.dateFor(item.horizon) }));
  }
  bulk(action: BulkAction) {
    const count = action.ids.length;
    this.safely(() => {
      if (action.action === 'delete') this.taskService.deleteMany(action.ids);
      else if (action.action === 'archive') this.taskService.archiveMany(action.ids);
      else if (action.action === 'done') this.taskService.patchMany(action.ids, { status: 'done' }, count > 1 ? `${count} tâches terminées.` : 'Tâche terminée.');
      else this.taskService.patchMany(action.ids, task => { const dueDate = this.dateFor(action.action as Horizon); return { dueDate, startDate: dueDate && task.startDate && dayKey(task.startDate) > dayKey(dueDate) ? undefined : task.startDate, status: task.status === 'done' ? 'todo' : task.status }; }, count > 1 ? `${count} tâches replanifiées.` : 'Tâche replanifiée.');
    });
  }
  toggleDone(task: Task) { this.safely(() => this.taskService.updateTaskStatus(task.id, task.status === 'done' ? 'todo' : 'done')); }
  toggleFocusStep(task: Task, id: string) { this.safely(() => this.taskService.toggleSubTask(task.id, id)); }
  toggleDetailStep(task: Task, id: string) { this.safely(() => this.taskService.toggleSubTask(task.id, id)); }
  moveTo(task: Task, horizon: Horizon) {
    this.safely(() => {
      if (horizon === 'done') { this.taskService.updateTaskStatus(task.id, 'done'); return; }
      const dueDate = this.dateFor(horizon);
      const startDate = task.startDate && dueDate && dayKey(task.startDate) > dayKey(dueDate) ? undefined : task.startDate;
      this.taskService.updateTask({ ...task, dueDate, startDate, status: task.status === 'done' ? 'todo' : task.status });
    });
  }
  getTasksByStatus(status: Status) {
    return status === 'todo' ? this.todoTasks() : status === 'in-progress' ? this.inProgressTasks() : this.doneTasks();
  }
  addTask(status: Status = 'todo') {
    this.creating.set({ status, projectId: this.taskService.filterProject() || undefined });
  }
  createFrom(value: NewTask) {
    const dueDate = value.when === 'none' ? undefined : new Date();
    if (dueDate && value.when !== 'today') dueDate.setDate(dueDate.getDate() + (value.when === 'week' ? 7 : 30));
    const before = new Set(this.taskService.tasks().map(t => t.id));
    this.safely(() => this.taskService.addTask({ title: value.title, description: value.description, status: value.status, priority: value.priority, projectId: value.projectId, assigneeId: value.assigneeId, dueDate, tags: [], subTasks: [] }));
    const created = this.taskService.activeTasks().find(t => !before.has(t.id));
    this.creating.set(null);
    if (value.open && created) this.handleTaskSelected(created);
  }
  handleTaskSelected(task: Task) { this.modalError.set(''); this.selectedTask = null; this.detailTask = task; }
  currentTask(task: Task) { return this.taskService.tasks().find(item => item.id === task.id) ?? task; }
  handleTaskEdit(task: Task) { this.modalError.set(''); this.selectedTask = task; this.modalMode = 'edit'; }
  handleTaskDelete(task: Task) { this.modalError.set(''); this.detailTask = null; this.selectedTask = task; this.modalMode = 'delete'; }
  closeModal() { this.selectedTask = null; }
  safely(action: () => void) {
    try { action(); } catch (error) { this.taskService.notice.set(error instanceof Error ? error.message : 'Action impossible.'); }
  }
  saveTask(task: Task) {
    this.modalError.set('');
    try {
      this.modalMode === 'create' ? this.taskService.addTask(task) : this.taskService.updateTask(task);
      if (this.hasActiveFilters()) this.resetFilters();
      this.archiveOpen.set(false);
      this.closeModal();
    } catch (error) {
      this.modalError.set(error instanceof Error ? error.message : 'Enregistrement impossible.');
    }
  }
  deleteConfirmed() {
    if (!this.selectedTask) return;
    try { this.taskService.deleteTask(this.selectedTask.id); this.closeModal(); }
    catch (error) { this.modalError.set(error instanceof Error ? error.message : 'Suppression impossible.'); }
  }
  archive(task: Task) { this.safely(() => this.taskService.archiveTask(task.id)); }
  restore(task: Task) { this.safely(() => this.taskService.restoreTask(task.id)); }
  duplicate(task: Task) { this.safely(() => this.taskService.duplicateTask(task)); }
  changeStatus(task: Task, status: Status) { this.safely(() => this.taskService.updateTaskStatus(task.id, status)); }
  toggleSubTask(subTaskId: string) {
    if (!this.selectedTask) return;
    try {
      const id = this.selectedTask.id;
      this.taskService.toggleSubTask(id, subTaskId);
      this.selectedTask = this.taskService.tasks().find(t => t.id === id) ?? null;
      this.modalError.set('');
    } catch (error) { this.modalError.set(error instanceof Error ? error.message : 'Modification impossible.'); }
  }
  openBoard(status: Status | 'all' = 'all') { this.resetFilters(); this.taskService.sort.set('manual'); this.taskService.filterStatus.set(status); this.archiveOpen.set(false); }
  examples() { this.safely(() => this.taskService.addExample()); }
  onTaskDropped(event: CdkDragDrop<Task[]>) {
    if (this.dragDisabled()) return;
    this.safely(() => {
      const id=event.item.data.id;
      const status=event.container.id as Status;
      const visible=this.getTasksByStatus(status).filter(t=>t.id!==id);
      const full=this.taskService.activeTasks().filter(t=>t.status===status && t.id!==id).sort((a,b)=>(a.order??0)-(b.order??0));
      const next=visible[event.currentIndex]; const previous=visible[event.currentIndex-1];
      const index=next?full.findIndex(t=>t.id===next.id):previous?full.findIndex(t=>t.id===previous.id)+1:full.length;
      this.taskService.reorderTask(id,status,index);
    });
  }
  resetFilters() {
    this.taskService.searchTerm.set(''); this.taskService.filterStatus.set('all');
    this.taskService.filterPriority.set('all'); this.taskService.filterTag.set(''); this.taskService.filterDue.set('all');
    this.taskService.filterProject.set('');
  }
  trackByStatus(_index: number, column: { status: Status }) { return column.status; }
  exportBackup() {
    this.safely(() => {
      const data = this.taskService.loadFailed() ? localStorage.getItem('mytaskboard_tasks') ?? '' :
        JSON.stringify(createTaskBackup(this.taskService.tasks()), null, 2);
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url;
      link.download = 'maat-' + new Date().toISOString().slice(0, 10) + '.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.taskService.notice.set('Sauvegarde téléchargée : tâches actives et archivées.');
    });
  }
  async importBackup(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.importing.set(true);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Le fichier dépasse 5 Mo.');
      const data = JSON.parse(await file.text());
      this.taskService.importTasks(readTaskBackup(data));
      if (data?.app === 'Maat' && data?.version === 1) {
        this.taskService.notice.set('Tâches de secours importées sans remplacer les tâches existantes. Les projets et objectifs ne sont pas restaurés par cet import.');
      }
    } catch (error) { this.taskService.notice.set(error instanceof Error ? error.message : 'Import impossible.'); }
    finally { input.value = ''; this.importing.set(false); }
  }
  @HostListener('document:keydown', ['$event'])
  shortcuts(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (this.selectedTask || event.ctrlKey || event.metaKey || event.altKey || target.closest('input,textarea,select,[contenteditable]')) return;
    if (event.key.toLowerCase() === 'n') { event.preventDefault(); this.addTask(); }
    if (event.key === '/') { event.preventDefault(); document.getElementById('task-search')?.focus(); }
  }
}
