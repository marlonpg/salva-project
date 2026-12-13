package com.salva.project.backend.api;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Checks the routines every hour and at startup, so a machine that was off when one was due
 * catches up the next time it runs. Nothing is sent: messages wait in Notificações.
 */
@Component
public class RoutineScheduler {

	private static final Logger logger = LoggerFactory.getLogger(RoutineScheduler.class);

	private final RoutineService service;

	public RoutineScheduler(RoutineService service) {
		this.service = service;
	}

	@Scheduled(cron = "${app.routines.cron:0 5 * * * *}", zone = "${app.invoices.zone:America/Sao_Paulo}")
	public void runDue() {
		try {
			service.runDue();
		} catch (RuntimeException e) {
			logger.warn("Routines failed: {}", e.getMessage());
		}
	}

	@EventListener(ApplicationReadyEvent.class)
	public void onStartup() {
		runDue();
	}
}
