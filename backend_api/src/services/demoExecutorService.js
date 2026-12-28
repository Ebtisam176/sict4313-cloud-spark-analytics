const demoTaskRepository = require("../repositories/demoTaskRepository");

const OPERATION_DELAY_MS = 2500;
const activeTimers = new Map();

function runningTaskTask(task, operationIndex) {
    return task.operation_states[operationIndex];
}

async function persistAndAdvance(taskId, operationIndex) {
    const task = await demoTaskRepository.findById(taskId);
    if (!task || task.status !== "running") return;
    const states = task.operation_states.map((state) => ({ ...state }));
    const now = new Date().toISOString();
    states[operationIndex] = { ...states[operationIndex], status: "completed", completed_at: now };
    if (operationIndex + 1 < states.length) {
        states[operationIndex + 1] = { ...states[operationIndex + 1], status: "running", started_at: now };
        await demoTaskRepository.update(taskId, { operation_states: states, status: "running" });
        scheduleCompletion(taskId, operationIndex + 1);
        return;
    }
    await demoTaskRepository.update(taskId, {
        operation_states: states,
        status: "completed",
        end_time: now
    });
    activeTimers.delete(taskId);
}

function scheduleCompletion(taskId, operationIndex) {
    const timer = setTimeout(() => {
        void persistAndAdvance(taskId, operationIndex);
    }, OPERATION_DELAY_MS);
    activeTimers.set(taskId, timer);
}

async function startTask(task) {
    if (activeTimers.has(task.task_id)) {
        const error = new Error("Demo task is already executing.");
        error.code = "DEMO_TASK_ALREADY_STARTED";
        error.status = 409;
        throw error;
    }
    const now = new Date().toISOString();
    const states = task.operation_states.map((state, index) => index === 0
        ? { ...state, status: "running", started_at: now }
        : { ...state, status: "pending", started_at: null, completed_at: null });
    const running = await demoTaskRepository.update(task.task_id, {
        status: "running",
        operation_states: states,
        start_time: now,
        end_time: null
    });
    scheduleCompletion(task.task_id, 0);
    return running;
}

async function recoverInterruptedTasks() {
    const tasks = await demoTaskRepository.readAll();
    for (const task of tasks) {
        if (task.status !== "running") continue;
        const states = task.operation_states.map((state) => state.status === "running"
            ? { ...state, status: "blocked", error_information: "Demo execution was interrupted; restart is required." }
            : state.status === "pending"
                ? { ...state, error_information: null }
                : state);
        await demoTaskRepository.update(task.task_id, {
            status: "blocked",
            operation_states: states,
            end_time: new Date().toISOString()
        });
    }
}

module.exports = { startTask, recoverInterruptedTasks, scheduleCompletion, persistAndAdvance };
