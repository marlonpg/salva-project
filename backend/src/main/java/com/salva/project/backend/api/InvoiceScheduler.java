package com.salva.project.backend.api;

import java.time.YearMonth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Prepares last month's notas fiscais once it is over. Checked every morning and at startup, so a
 * machine that was off on the 1st catches up the next time it runs. Nothing is sent: the messages
 * wait in Notificações for an admin.
 */
@Component
public class InvoiceScheduler {

	private static final Logger logger = LoggerFactory.getLogger(InvoiceScheduler.class);

	private final InvoiceService service;

	public InvoiceScheduler(InvoiceService service) {
		this.service = service;
	}

	@Scheduled(cron = "${app.invoices.cron:0 0 7 * * *}", zone = "${app.invoices.zone:America/Sao_Paulo}")
	public void prepareLastMonthIfDue() {
		YearMonth month = service.lastClosedMonth();
		try {
			if (!service.prepared(month)) {
				InvoiceService.PrepareResult result = service.prepare(month);
				logger.info("Notas fiscais de {} preparadas: {} novas", month, result.created());
			}
		} catch (RuntimeException e) {
			logger.warn("Could not prepare invoices for {}: {}", month, e.getMessage());
		}
	}

	@EventListener(ApplicationReadyEvent.class)
	public void onStartup() {
		prepareLastMonthIfDue();
	}
}
