package com.salva.project.backend.api;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.salva.project.backend.domain.Routine.Frequency;

class RoutineMessagesTest {

	private static final ZoneId SP = ZoneId.of("America/Sao_Paulo");

	private static ZonedDateTime at(int month, int day, int hour) {
		return ZonedDateTime.of(2026, month, day, hour, 0, 0, 0, SP);
	}

	@Test
	void runsOncePerPeriodFromSevenOClock() {
		// Thursday 10 Dec 2026
		assertTrue(RoutineMessages.due(Frequency.DAILY, null, at(12, 10, 8)));
		assertFalse(RoutineMessages.due(Frequency.DAILY, null, at(12, 10, 6)));
		assertFalse(RoutineMessages.due(Frequency.DAILY, at(12, 10, 7).toInstant(), at(12, 10, 20)));
		assertTrue(RoutineMessages.due(Frequency.DAILY, at(12, 9, 9).toInstant(), at(12, 10, 7)));

		// weekly = since Monday 07:00; a machine that was off on Monday catches up later in the week
		assertTrue(RoutineMessages.due(Frequency.WEEKLY, at(12, 4, 9).toInstant(), at(12, 10, 8)));
		assertFalse(RoutineMessages.due(Frequency.WEEKLY, at(12, 7, 9).toInstant(), at(12, 10, 8)));

		assertFalse(RoutineMessages.due(Frequency.MONTHLY, at(12, 1, 7).toInstant(), at(12, 31, 23)));
		assertTrue(RoutineMessages.due(Frequency.MONTHLY, at(11, 30, 7).toInstant(), at(12, 2, 8)));
	}

	@Test
	void messagesListWhatMatters() {
		String expiring = RoutineMessages.expiringBody(List.of(
			new RoutineMessages.ExpiringLot("Dipirona", "A12", LocalDate.of(2026, 12, 1), new BigDecimal("8.0"), "ml")), 30, LocalDate.of(2026, 12, 10));
		assertTrue(expiring.contains("Dipirona (lote A12): venceu em 01/12/2026 · disponível 8 ml"));

		String low = RoutineMessages.lowStockBody(List.of(new RoutineMessages.LowStock("Tramadol", BigDecimal.ZERO, "ml")), 0);
		assertTrue(low.contains("Tramadol: sem estoque"));

		String payment = RoutineMessages.paymentBody("Ana Souza", List.of(
			new RoutineMessages.OpenTransport(LocalDate.of(2026, 11, 20), "Thor", new BigDecimal("300"))));
		assertTrue(payment.startsWith("Olá Ana!"));
		assertTrue(payment.contains("20/11/2026 · Thor"));
		assertTrue(payment.contains("Total: R$"));
	}

	@Test
	void teamToPayListsEveryMemberAndTheTotal() {
		String body = RoutineMessages.teamToPayBody(List.of(new RoutineMessages.TeamToPay(LocalDate.of(2026, 12, 5), "Thor",
			List.of("Vitória: R$ 150,00", "Rafa: R$ 100,00"), new BigDecimal("250"))));
		assertTrue(body.contains("05/12/2026 · Thor"));
		assertTrue(body.contains("Vitória: R$ 150,00"));
		assertTrue(body.contains("Total a pagar: R$"));
	}
}
