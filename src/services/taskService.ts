import { BaseService } from "./baseService.js";
import { AxiosRequestConfig, AxiosResponse } from "axios";
import { UserToken } from "../types/service.js";
import { Task, ApiResponse } from "../types/api.js";
import FormData from "form-data";

export interface TaskFilters {
  category?: string;
  status?: string;
  minBudget?: number;
  maxBudget?: number;
  city?: string;
  search?: string;
  suburb?: string;
  remotely?: string | boolean;
  sortBy?: string;
  excludeRequesterId?: string;
  limit?: number;
  page?: number;
  assigneeId?: string;
  posterUid?: string;
  requesterId?: string;
}

/** When LOCAL_TEST is on, task-service may skip SMS / use fixed OTP for start-work (opt-in upstream). */
function withLocalTestHeader(config: AxiosRequestConfig): AxiosRequestConfig {
  const allow =
    process.env.LOCAL_TEST === "true" || process.env.LOCAL_TEST === "1";
  if (!allow) return config;
  return {
    ...config,
    headers: {
      ...config.headers,
      "X-Extrahand-Local-Test": "1",
    },
  };
}

export class TaskService extends BaseService {
  /** Image uploads (compress + storage) need longer than default API calls. */
  private readonly uploadTimeoutMs = 120_000;
  /** Recurring visit reads may merge schedule + payment state. */
  private readonly recurringReadTimeoutMs = 45_000;
  private readonly createTaskTimeoutMs = 60_000;
  /** Recurring mutations may refund / open the next visit; must outlast the slowest backend path. */
  private readonly recurringMutationTimeoutMs = 45_000;

  constructor() {
    const serviceURL = process.env.TASK_SERVICE_URL || "http://localhost:4002";
    console.log(`🔧 [TaskService] Initializing with URL: ${serviceURL}`);
    super({
      serviceName: "TaskService",
      baseURL: serviceURL,
      timeout: 15000,
    });
  }

  async getTasks(
    filters: TaskFilters,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<Task[]>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: filters,
      })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<Task[]>>("/api/v1/tasks", config)
    );
  }

  async getMyTasks(
    filters: { status?: string; limit?: number; page?: number; type?: string; include?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<{ tasks: Task[]; pagination: any }>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: filters,
      })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<{ tasks: Task[]; pagination: any }>>(
        "/api/v1/tasks/my-tasks",
        config
      )
    );
  }

  async getTrackingBundle(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringReadTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.get(`/api/v1/tasks/${encodeURIComponent(taskId)}/tracking-bundle`, config)
    );
  }

  /** Helper pushes a live location point (REST fallback channel). */
  async postHelperLocation(
    taskId: string,
    body: { lat: number; lng: number; timestamp: number },
    userToken: UserToken
  ): Promise<AxiosResponse> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/helper-location`,
        body,
        config
      )
    );
  }

  /** Customer-side poll: last Redis-cached partner location for a task. */

  async getMyApplicationForTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.get(`/api/v1/tasks/${encodeURIComponent(taskId)}/my-application`, config)
    );
  }

  async getTaskById(
    taskId: string,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringReadTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<Task>>(`/api/v1/tasks/${taskId}`, config)
    );
  }

  async acceptOpenTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/accept`,
        {},
        config,
      )
    );
  }

  async rejectOpenTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<{ taskId: string; rejected: boolean }>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<{ taskId: string; rejected: boolean }>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/reject`,
        {},
        config,
      )
    );
  }

  async createTask(
    taskData: Partial<Task>,
    userToken: UserToken,
    idempotencyKey?: string
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        timeout: this.createTaskTimeoutMs,
        ...(idempotencyKey
          ? { headers: { "Idempotency-Key": idempotencyKey.slice(0, 128) } }
          : {}),
      }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>("/api/v1/tasks", taskData, config)
    );
  }

  async updateTask(
    taskId: string,
    taskData: Partial<Task>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.put<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}`,
        taskData,
        config
      )
    );
  }

  async getTaskRescheduleEligibility(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/reschedule/eligibility`,
        config
      )
    );
  }

  async getTaskRescheduleSlots(
    taskId: string,
    params: { date?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken, { params }));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/reschedule/slots`,
        config
      )
    );
  }

  async rescheduleTaskVisit(
    taskId: string,
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/reschedule`,
        body,
        config
      )
    );
  }

  async getConsultationFlow(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/consultation-flow`,
        config
      )
    );
  }

  async submitConsultationAssessment(
    taskId: string,
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/consultation/assessment`,
        body,
        config
      )
    );
  }

  async createConsultationQuotation(
    taskId: string,
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/consultation/quotation`,
        body,
        config
      )
    );
  }

  async acceptConsultationQuotation(
    taskId: string,
    quotationId: string,
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/consultation/quotation/${encodeURIComponent(quotationId)}/accept`,
        body,
        config
      )
    );
  }

  async rejectConsultationQuotation(
    taskId: string,
    quotationId: string,
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/consultation/quotation/${encodeURIComponent(quotationId)}/reject`,
        body,
        config
      )
    );
  }

  async getProjectExecution(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/project-execution`,
        config
      )
    );
  }

  async startProjectDay(
    taskId: string,
    dayNumber: number,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/project-execution/start-day`,
        { dayNumber },
        config
      )
    );
  }

  async completeProjectDay(
    taskId: string,
    body: { dayNumber: number; notes?: string; proofUrls?: string[] },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/project-execution/complete-day`,
        body,
        config
      )
    );
  }

  async completeProjectExecution(
    taskId: string,
    body: { proofUrls: string[]; notes?: string; endedEarly?: boolean },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/project-execution/complete`,
        body,
        config
      )
    );
  }

  async deleteTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<void>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.delete<ApiResponse<void>>(`/api/v1/tasks/${taskId}`, config)
    );
  }

  async getTaskApplications(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any[]>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { params: { taskId } })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any[]>>("/api/v1/applications", config)
    );
  }

  async getApplications(
    queryParams: Record<string, any>,
    userToken: UserToken | undefined
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: queryParams,
      })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/applications", config)
    );
  }

  async submitApplication(
    applicationData: any,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        "/api/v1/applications",
        applicationData,
        config
      )
    );
  }

  async getApplication(
    applicationId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/applications/${applicationId}`,
        config
      )
    );
  }

  async updateApplication(
    applicationId: string,
    updateData: any,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.put<ApiResponse<any>>(
        `/api/v1/applications/${applicationId}`,
        updateData,
        config
      )
    );
  }

  /** Tasker edits own pending application (PATCH — distinct from PUT status updates). */
  async editApplication(
    applicationId: string,
    body: any,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.patch<ApiResponse<any>>(
        `/api/v1/applications/${applicationId}`,
        body,
        config
      )
    );
  }

  async negotiateApplication(
    applicationId: string,
    negotiationData: any,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/applications/${applicationId}/negotiate`,
        negotiationData,
        config
      )
    );
  }

  async withdrawPendingApplication(
    applicationId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<void>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<void>>(
        `/api/v1/applications/${applicationId}/withdraw-pending`,
        {},
        config
      )
    );
  }

  async withdrawAcceptedApplication(
    applicationId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<void>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    const body: any = {};
    if (reason) {
      body.reason = reason;
    }

    return this.handleRequest(() =>
      this.client.post<ApiResponse<void>>(
        `/api/v1/applications/${applicationId}/withdraw-accepted`,
        body,
        config
      )
    );
  }

  async uploadTaskImage(
    formData: FormData,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<{ url: string; key: string }>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        headers: {
          ...formData.getHeaders(),
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<{ url: string; key: string }>>(
        `/api/v1/uploads/task-image`,
        formData,
        { ...config, timeout: this.uploadTimeoutMs },
      )
    );
  }

  async uploadCompletionProof(
    taskId: string,
    formData: FormData,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<{ url: string; key: string }>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        headers: {
          ...formData.getHeaders(),
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<{ url: string; key: string }>>(
        `/api/v1/uploads/completion-proof/${taskId}`,
        formData,
        { ...config, timeout: this.uploadTimeoutMs },
      )
    );
  }

  async uploadMultipleCompletionProofs(
    taskId: string,
    formData: FormData,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<{ urls: string[] }>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        headers: {
          ...formData.getHeaders(),
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<{ urls: string[] }>>(
        `/api/v1/uploads/completion-proof/${taskId}/multiple`,
        formData,
        { ...config, timeout: this.uploadTimeoutMs },
      )
    );
  }

  async getTaskQuestions(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any[]>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any[]>>(
        `/api/v1/tasks/${taskId}/questions`,
        config
      )
    );
  }

  async askQuestion(
    taskId: string,
    questionData: { question: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/questions`,
        questionData,
        config
      )
    );
  }

  async answerQuestion(
    taskId: string,
    questionId: string,
    answerData: { answer: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/questions/${questionId}/answer`,
        answerData,
        config
      )
    );
  }

  async deleteQuestion(
    taskId: string,
    questionId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<void>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.delete<ApiResponse<void>>(
        `/api/v1/tasks/${taskId}/questions/${questionId}`,
        config
      )
    );
  }

  async updateTaskStatus(
    taskId: string,
    status: string,
    userToken: UserToken,
    cancellationReason?: string
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    const body: any = { status };
    if (cancellationReason) {
      body.cancellationReason = cancellationReason;
    }

    return this.handleRequest(() =>
      this.client.patch<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/status`,
        body,
        config
      )
    );
  }

  async submitCompletionProof(
    taskId: string,
    data: { proofUrls?: string[]; notes?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(`/api/v1/tasks/${taskId}/submit-proof`, data, config)
    );
  }

  /**
   * Partner/helper completion submit — uses task-service `/complete`
   * (Book Now auto-completes here; marketplace stays pending approval).
   */
  async submitCompletion(
    taskId: string,
    data: { proofUrls?: string[]; notes?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(`/api/v1/tasks/${taskId}/complete`, data, config)
    );
  }

  async sendStartOtp(
    taskId: string,
    userToken: UserToken,
    journeyStarted?: { at: string; location: { lat: number; lng: number } }
  ): Promise<AxiosResponse<ApiResponse<{ sentTo: string }>>> {
    const config = withLocalTestHeader(
      this.addServiceAuth(this.forwardUserAuth(userToken)),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<{ sentTo: string }>>(
        `/api/v1/tasks/${taskId}/start-otp/send`,
        { journeyStarted },
        config
      )
    );
  }

  async resendStartOtp(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<{ sentTo: string }>>> {
    const config = withLocalTestHeader(
      this.addServiceAuth(this.forwardUserAuth(userToken)),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<{ sentTo: string }>>(
        `/api/v1/tasks/${taskId}/start-otp/resend`,
        {},
        config
      )
    );
  }

  async verifyStartOtp(
    taskId: string,
    otp: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = withLocalTestHeader(
      this.addServiceAuth(this.forwardUserAuth(userToken)),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/start-otp/verify`,
        { otp },
        config
      )
    );
  }

  async getStartOtp(
    taskId: string,
    userToken: UserToken
  ): Promise<
    AxiosResponse<
      ApiResponse<{
        otp: string | null;
        executionPhase: string | null;
      }>
    >
  > {
    const config = withLocalTestHeader(
      this.addServiceAuth(this.forwardUserAuth(userToken)),
    );

    return this.handleRequest(() =>
      this.client.get<
        ApiResponse<{
          otp: string | null;
          executionPhase: string | null;
        }>
      >(`/api/v1/tasks/${taskId}/start-otp`, config)
    );
  }

  async getPartnerLocation(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/partner-location`,
        config
      )
    );
  }

  async reportHelperLocation(
    taskId: string,
    data: {
      lat: number;
      lng: number;
      timestamp?: number;
      forcePersist?: boolean;
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/helper-location`,
        data,
        config
      )
    );
  }

  async markExecutionArrived(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = withLocalTestHeader(
      this.addServiceAuth(this.forwardUserAuth(userToken)),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/execution-phase/arrived`,
        {},
        config
      )
    );
  }

  async approveCompletion(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/approve-completion`,
        {},
        config
      )
    );
  }

  async rejectCompletion(
    taskId: string,
    data: { reason?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/reject-completion`,
        data,
        config
      )
    );
  }

  async requestChanges(
    taskId: string,
    data: { message?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/request-changes`,
        data,
        config
      )
    );
  }

  // Reverted: additional quote / selfie-work-evidence tracking flow disabled in gateway.
  // async createAdditionalQuoteRequest(...) {}
  // async getAdditionalQuoteRequests(...) {}
  // async getActiveAdditionalQuoteRequest(...) {}
  // async acceptAdditionalQuoteRequest(...) {}
  // async rejectAdditionalQuoteRequest(...) {}
  // async withdrawAdditionalQuoteRequest(...) {}

  async followTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/follow`,
        {},
        config
      )
    );
  }

  async unfollowTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.delete<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/follow`,
        config
      )
    );
  }

  async checkFollowStatus(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/follow`,
        config
      )
    );
  }

  async getFollowedTasks(
    page: number,
    limit: number,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: { page, limit },
      })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/tasks/followed", config)
    );
  }

  async reportTask(
    taskId: string,
    reason: string,
    description: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    const body: any = { reason };
    if (description) {
      body.description = description;
    }

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/report`,
        body,
        config
      )
    );
  }

  async getTaskReports(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${taskId}/reports`,
        config
      )
    );
  }

  async getNearbyTasks(
    params: {
      lat: number;
      lng: number;
      radiusKm?: number;
      status?: string;
      limit?: number;
      page?: number;
      category?: string;
      city?: string;
      search?: string;
      minBudget?: number;
      maxBudget?: number;
      remotely?: string;
      sortBy?: string;
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task[]>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params,
      })
    );

    return this.handleRequest(() =>
      this.client.get<ApiResponse<Task[]>>("/api/v1/tasks/nearby", config)
    );
  }

  // ── Global Budget Revision ─────────────────────────────────────────────────

  async reviseBudget(
    taskId: string,
    body: { newAmount: number; reason?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<Task>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<Task>>(
        `/api/v1/tasks/${taskId}/revise-budget`,
        body,
        config
      )
    );
  }

  async getRecurringVisits(
    taskId: string,
    userToken: UserToken,
    options?: { syncPayments?: boolean; scope?: 'work_details' | 'full' },
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringReadTimeoutMs }),
    );

    const params = new URLSearchParams();
    if (options?.syncPayments) params.set('sync', 'true');
    if (options?.scope === 'work_details') params.set('scope', 'work_details');
    const query = params.toString() ? `?${params.toString()}` : '';

    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits${query}`,
        config
      )
    );
  }

  async confirmRecurringVisitPayment(
    taskId: string,
    visitId: string,
    escrowId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/confirm-payment`,
        { escrowId },
        config
      )
    );
  }

  async skipRecurringVisit(
    taskId: string,
    visitId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/skip`,
        reason ? { reason } : {},
        config
      )
    );
  }

  async cancelRecurringVisit(
    taskId: string,
    visitId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/cancel`,
        reason ? { reason } : {},
        config
      )
    );
  }

  async endRecurringPlan(
    taskId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/plan/end`,
        reason ? { reason } : {},
        config
      )
    );
  }

  async resumeRecurringPlan(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/plan/resume`,
        {},
        config
      )
    );
  }

  async openNextRecurringVisitPayment(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringReadTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/plan/open-next-payment`,
        {},
        config
      )
    );
  }

  async rescheduleRecurringVisit(
    taskId: string,
    visitId: string,
    body: {
      newDate: string;
      scheduledTimeStart?: string;
      scheduledTimeEnd?: string;
      reason?: string;
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/reschedule`,
        body,
        config
      )
    );
  }

  async requestRecurringVisitReschedule(
    taskId: string,
    visitId: string,
    body: {
      newDate: string;
      scheduledTimeStart?: string;
      scheduledTimeEnd?: string;
      reason?: string;
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/reschedule/request`,
        body,
        config
      )
    );
  }

  async respondRecurringVisitReschedule(
    taskId: string,
    visitId: string,
    approved: boolean,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/reschedule/respond`,
        { approved },
        config
      )
    );
  }

  async requestRecurringVisitCancel(
    taskId: string,
    visitId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/cancel/request`,
        reason ? { reason } : {},
        config
      )
    );
  }

  async respondRecurringVisitCancel(
    taskId: string,
    visitId: string,
    approved: boolean,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/visits/${encodeURIComponent(visitId)}/cancel/respond`,
        { approved },
        config
      )
    );
  }

  async pauseRecurringPlan(
    taskId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/plan/pause`,
        reason ? { reason } : {},
        config
      )
    );
  }

  async leaveRecurringPlan(
    taskId: string,
    reason: string | undefined,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: this.recurringMutationTimeoutMs }),
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/tasks/${encodeURIComponent(taskId)}/recurring/plan/leave`,
        reason ? { reason } : {},
        config
      )
    );
  }

  async respondToRevision(
    applicationId: string,
    body: { action: "keep" | "revise" | "withdraw"; newAmount?: number },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );

    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/applications/${applicationId}/respond-to-revision`,
        body,
        config
      )
    );
  }

  // Book Now — catalog (task-service)
  async listCatalogCategories(
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/catalog/categories", config)
    );
  }

  async getBookNowAvailability(
    location?: { area?: string; city?: string; state?: string; pinCode?: string; coordinates?: string },
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { params: location }),
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        '/api/v1/catalog/book-now/availability',
        config,
      )
    );
  }

  async getCatalogCategory(
    slug: string,
    userToken?: UserToken | null,
    location?: { area?: string; city?: string; state?: string; pinCode?: string; coordinates?: string }
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken, { params: location }));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/categories/${encodeURIComponent(slug)}`,
        config
      )
    );
  }

  async getHourlyHelperSkusByCategoryId(
    categoryId: string | undefined,
    userToken?: UserToken | null,
    location?: { area?: string; city?: string; state?: string; pinCode?: string; coordinates?: string }
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const params = { ...(location || {}), ...(categoryId ? { categoryId } : {}) };
    const config = this.addServiceAuth(this.forwardUserAuth(userToken, { params }));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        '/api/v1/catalog/categories/hourly-helper/diagnostic',
        config,
      )
    );
  }

  async getBookNowHubCatalog(
    previewLimit: number | undefined,
    userToken?: UserToken | null,
    location?: { area?: string; city?: string; state?: string; pinCode?: string; coordinates?: string },
    featuredOnly = false,
    includeLocationPricing = true,
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: {
          ...(location || {}),
          ...(previewLimit ? { previewLimit } : {}),
          ...(featuredOnly ? { featuredOnly: true } : {}),
          ...(!includeLocationPricing ? { includeLocationPricing: false } : {}),
        },
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/catalog/book-now/hub", config)
    );
  }

  async getBookNowHomeCategories(
    userToken?: UserToken | null,
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken || undefined));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/catalog/home-categories', config)
    );
  }

  async listCustomerHomePromotions(
    userToken?: UserToken | null,
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken || undefined));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/catalog/home-promotions', config)
    );
  }

  async getBookNowCategoryPackages(
    slug: string,
    userToken?: UserToken | null,
    location?: { area?: string; city?: string; state?: string; pinCode?: string; coordinates?: string }
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken, { params: location }));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/categories/${encodeURIComponent(slug)}/packages`,
        config
      )
    );
  }

  async getBookNowLocationQuote(
    body: unknown,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>("/api/v1/catalog/book-now/location-quote", body, config)
    );
  }

  async getCatalogCategoryContent(
    slug: string,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/categories/${encodeURIComponent(slug)}/content`,
        config
      )
    );
  }

  async getCatalogSku(
    skuSlug: string,
    categorySlug: string | undefined,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: categorySlug ? { categorySlug } : undefined,
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/skus/${encodeURIComponent(skuSlug)}`,
        config
      )
    );
  }

  async getCatalogSkuContent(
    skuSlug: string,
    categorySlug: string | undefined,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: categorySlug ? { categorySlug } : undefined,
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/skus/${encodeURIComponent(skuSlug)}/content`,
        config
      )
    );
  }

  async resolveCatalogSkuContent(
    params: { categorySlug: string; taskTitle?: string; skuSlug?: string },
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: {
          categorySlug: params.categorySlug,
          ...(params.taskTitle ? { taskTitle: params.taskTitle } : {}),
          ...(params.skuSlug ? { skuSlug: params.skuSlug } : {}),
        },
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/catalog/skus/content/resolve', config)
    );
  }

  async listHelpSupportCategories(
    variant: 'customer' | 'helper',
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/help-support/${encodeURIComponent(variant)}`,
        config
      )
    );
  }

  async getHelpSupportCategory(
    variant: 'customer' | 'helper',
    categoryKey: string,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/catalog/help-support/${encodeURIComponent(variant)}/${encodeURIComponent(categoryKey)}`,
        config
      )
    );
  }

  async checkCatalogPinCode(
    pinCode: string,
    city: string | undefined,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const uid =
      userToken?.uid != null && String(userToken.uid).trim() !== ''
        ? String(userToken.uid).trim()
        : undefined;

    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: {
          pinCode,
          ...(city ? { city } : {}),
          ...(uid ? { firebaseUid: uid } : {}),
        },
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/catalog/areas/check", config)
    );
  }

  // Book Now — bookings (task-service)
  async createBooking(
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>("/api/v1/bookings", body, config)
    );
  }

  async createBookServicesAssistantConversation(
    body: { bookingOrderId: string; taskId?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        "/api/v1/book-services/assistant/conversations",
        body,
        config
      )
    );
  }

  async getBookServicesAssistantConversation(
    conversationId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/book-services/assistant/conversations/${encodeURIComponent(conversationId)}`,
        config
      )
    );
  }

  async sendBookServicesAssistantMessage(
    conversationId: string,
    body: { text: string; optionId?: string; clientMessageId?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-services/assistant/conversations/${encodeURIComponent(conversationId)}/messages`,
        body,
        config
      )
    );
  }

  async endBookServicesAssistantConversation(
    conversationId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-services/assistant/conversations/${encodeURIComponent(conversationId)}/end`,
        {},
        config
      )
    );
  }

  async getBookNowSlotAvailability(
    params: {
      date: string;
      city: string;
      durationMinutes?: string;
      availabilityMode?: 'hourly' | 'standard';
      area?: string;
      serviceArea?: string;
      serviceAddress?: string;
      lat?: string;
      lng?: string;
      preferredHelperGender?: string;
      categorySlug?: string;
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const queryParams: Record<string, string> = {
      date: params.date,
      city: params.city,
    };
    if (params.durationMinutes) {
      queryParams.durationMinutes = params.durationMinutes;
    }
    queryParams.availabilityMode = params.availabilityMode || 'standard';
    if (params.area) {
      queryParams.area = params.area;
    }
    if (params.serviceArea) {
      queryParams.serviceArea = params.serviceArea;
    }
    if (params.serviceAddress) {
      queryParams.serviceAddress = params.serviceAddress;
    }
    if (params.lat) {
      queryParams.lat = params.lat;
    }
    if (params.lng) {
      queryParams.lng = params.lng;
    }
    if (params.preferredHelperGender) {
      queryParams.preferredHelperGender = params.preferredHelperGender;
    }
    if (params.categorySlug) {
      queryParams.categorySlug = params.categorySlug;
    }
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: queryParams,
        // Partner capacity scans profiles + tasks; allow up to 30s.
        timeout: 30_000,
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/bookings/slot-availability", config)
    );
  }

  async getHourlyHelperAvailability(
    params: { area?: string; address?: string; city?: string; state?: string },
    userToken: UserToken,
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const queryParams: Record<string, string> = {};
    if (params.area) queryParams.area = params.area;
    if (params.address) queryParams.address = params.address;
    if (params.city) queryParams.city = params.city;
    if (params.state) queryParams.state = params.state;
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { params: queryParams }),
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/bookings/hourly-helper-availability", config),
    );
  }

  async getBookingOrderIdForTask(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/bookings/by-task/${encodeURIComponent(taskId)}`,
        config
      )
    );
  }

  async getBookingOrder(
    orderId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}`,
        config
      )
    );
  }

  async getBookingRescheduleEligibility(
    orderId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/reschedule/eligibility`,
        config
      )
    );
  }

  async getBookingRescheduleSlots(
    orderId: string,
    params: { date?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken, { params }));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/reschedule/slots`,
        config
      )
    );
  }

  async rescheduleBookingOrder(
    orderId: string,
    body: Record<string, unknown>,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/reschedule`,
        body,
        config
      )
    );
  }

  async listMyBookings(
    params: { limit?: number; page?: number },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { params })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>("/api/v1/bookings/mine", config)
    );
  }

  async listMyMaintenancePackages(
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        "/api/v1/bookings/maintenance-packages/mine",
        config
      )
    );
  }

  async scheduleMaintenancePackageVisit(
    orderId: string,
    itemId: string,
    body: {
      scheduledDate: string;
      scheduledTimeStart: string;
      scheduledTimeEnd?: string;
      timeSlot?: 'morning' | 'midday' | 'afternoon' | 'evening';
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/maintenance-packages/${encodeURIComponent(orderId)}/visits/${encodeURIComponent(itemId)}/schedule`,
        body,
        config
      )
    );
  }

  async rescheduleMaintenancePackageVisit(
    orderId: string,
    itemId: string,
    body: {
      scheduledDate: string;
      scheduledTimeStart: string;
      scheduledTimeEnd?: string;
      timeSlot?: 'morning' | 'midday' | 'afternoon' | 'evening';
      reason?: string;
    },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/maintenance-packages/${encodeURIComponent(orderId)}/visits/${encodeURIComponent(itemId)}/reschedule`,
        body,
        config
      )
    );
  }

  async cancelMaintenancePackage(
    orderId: string,
    packageGroupId: string,
    body: { reason?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/maintenance-packages/${encodeURIComponent(orderId)}/groups/${encodeURIComponent(packageGroupId)}/cancel`,
        body,
        config
      )
    );
  }

  async listMyPendingRefundFollowUps(
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(this.forwardUserAuth(userToken));
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>(
        '/api/v1/bookings/refund-follow-ups/mine',
        config
      )
    );
  }

  async cancelBookingOrderItem(
    orderId: string,
    body: { taskId: string; reason?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/cancel-item`,
        body,
        config
      )
    );
  }

  async cancelBookingOrder(
    orderId: string,
    body: { reason?: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/cancel`,
        body,
        config
      )
    );
  }

  async abandonUnpaidBookingOrder(
    orderId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/abandon`,
        {},
        config
      )
    );
  }

  async confirmBookingPayment(
    orderId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/bookings/${encodeURIComponent(orderId)}/confirm-payment`,
        {},
        config
      )
    );
  }

  // ─── Book Now Partner APIs ────────────────────────────────────────────────

  /**
   * GET /api/v1/book-now/available-leads
   * Returns unassigned Book Now tasks matching the partner's work areas.
   * Supports optional ?categories=cleaning,repair&lat=...&lng=...&radiusKm=50
   */
  async getAvailableBookNowLeads(
    params: { categories?: string; lat?: number; lng?: number; radiusKm?: number },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { params })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/book-now/available-leads', config)
    );
  }

  /**
   * GET /api/v1/book-now/available-qc-orders
   * Returns unassigned Quick Commerce orders within 3 km of partner.
   */
  async getAvailableQcOrders(
    params: { lat?: number; lng?: number },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { params })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/book-now/available-qc-orders', config)
    );
  }

  /**
   * POST /api/v1/book-now/qc-orders/:id/apply
   * Atomically claims an available Quick Commerce order for the partner.
   */
  async applyQcOrder(
    orderId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-now/qc-orders/${encodeURIComponent(orderId)}/apply`,
        {},
        config
      )
    );
  }

  /**
   * POST /api/v1/book-now/qc-orders/:id/complete
   * Partner marks a Quick Commerce order as delivered and triggers payout.
   */
  async completeQcOrder(
    orderId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-now/qc-orders/${encodeURIComponent(orderId)}/complete`,
        {},
        config
      )
    );
  }

  /**
   * POST /api/v1/book-now/tasks/:id/partner-accept
   * Atomically assigns the task to the authenticated partner.
   */
  async acceptBookNowLead(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-now/tasks/${encodeURIComponent(taskId)}/partner-accept`,
        {},
        config
      )
    );
  }

  /**
   * GET /api/v1/book-now/my-offers
   * Returns active Book Now offers specifically addressed to this partner.
   */
  async getMyBookNowOffers(
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/book-now/my-offers', config)
    );
  }

  /**
   * POST /api/v1/book-now/tasks/:id/offer-response
   * Accepts or permanently rejects an addressed Book Now offer.
   */
  async respondToBookNowOffer(
    taskId: string,
    body: { action: 'accept' | 'reject' },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-now/tasks/${encodeURIComponent(taskId)}/offer-response`,
        body,
        config
      )
    );
  }

  /**
   * GET /api/v1/book-now/my-leads
   * Returns the partner's accepted/active Book Now tasks.
   */
  async getMyBookNowLeads(
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/book-now/my-leads', config)
    );
  }

  /**
   * POST /api/v1/book-now/service-area-change-preview
   * Previews unstarted partner jobs affected by a proposed service-area change.
   */
  async previewPartnerServiceAreaChange(
    body: { workAreas: string[]; location?: unknown },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        '/api/v1/book-now/service-area-change-preview',
        body,
        config
      )
    );
  }

  /**
   * PATCH /api/v1/book-now/tasks/:id/status
   * Partner updates the status of their own active Book Now task.
   */
  async updateBookNowLeadStatus(
    taskId: string,
    body: { status: string },
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.patch<ApiResponse<any>>(
        `/api/v1/book-now/tasks/${encodeURIComponent(taskId)}/status`,
        body,
        config
      )
    );
  }

  /**
   * POST /api/v1/book-now/tasks/:id/confirm-assignment
   * Partner confirms acknowledgement of their auto-assigned Book Now lead.
   */
  async confirmBookNowLead(
    taskId: string,
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.post<ApiResponse<any>>(
        `/api/v1/book-now/tasks/${encodeURIComponent(taskId)}/confirm-assignment`,
        {},
        config
      )
    );
  }

  /**
   * GET /api/v1/book-now/cancellation-pass-status
   * Returns the partner's current month cancellation pass status.
   */
  async getCancellationPassStatus(
    userToken: UserToken
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, { timeout: 60_000 })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/book-now/cancellation-pass-status', config)
    );
  }

  async getBanners(
    placement?: string,
    activeOnly?: boolean,
    userToken?: UserToken | null
  ): Promise<AxiosResponse<ApiResponse<any>>> {
    const config = this.addServiceAuth(
      this.forwardUserAuth(userToken, {
        params: {
          ...(placement ? { placement } : {}),
          ...(activeOnly !== undefined ? { activeOnly: String(activeOnly) } : {}),
        },
      })
    );
    return this.handleRequest(() =>
      this.client.get<ApiResponse<any>>('/api/v1/catalog/banners', config)
    );
  }
}

export const taskService = new TaskService();
