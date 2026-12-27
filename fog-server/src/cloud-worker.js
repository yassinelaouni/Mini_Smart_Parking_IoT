
function startCloudWorker(store) {

    const cloudUrl = process.env.CLOUD_URL;
    const token = process.env.CLOUD_INGEST_TOKEN;

    if (!cloudUrl || !token) {

        console.log("Cloud synchronization disabled");

        return () => {};
    }

    let working = false;

    async function synchronize() {

        if (working) return;

        working = true;

        try {

            const events = store.pending(50);

            for (const event of events) {

                try {

                    const response = await fetch(
                        `${cloudUrl}/api/ingest`,
                        {
                            method: "POST",

                            headers: {
                                "Content-Type": "application/json",
                                "x-ingest-token": token
                            },

                            body: JSON.stringify(event.payload),

                            signal: AbortSignal.timeout(5000)
                        }
                    );

                    if (!response.ok) {
                        throw new Error(
                            `HTTP ${response.status}`
                        );
                    }

                    store.markSent(event.event_id);

                    console.log(
                        "Cloud event sent:",
                        event.event_id
                    );

                } catch (error) {

                    store.markFailed(event.event_id);

                    console.error(
                        "Cloud sync failed:",
                        error.message
                    );
                }
            }

        } finally {

            working = false;
        }
    }

    const timer = setInterval(synchronize, 2000);

    synchronize();

    return () => clearInterval(timer);
}

module.exports = { startCloudWorker };
