package com.salva.project.backend.api;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.List;

import com.salva.project.backend.domain.Routine;

/** When routines are due and the text of what they prepare. Pure functions, so they are easy to test. */
final class RoutineMessages {

	/** Routines run from this hour on, so messages are ready in the morning. */
	static final int RUN_HOUR = 7;
	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

	private RoutineMessages() {
	}

	/** Has it not run yet in the current day/week/month (counted from 07:00)? */
	static boolean due(Routine.Frequency frequency, Instant lastRun, ZonedDateTime now) {
		LocalDate day = switch (frequency) {
			case DAILY -> now.toLocalDate();
			case WEEKLY -> now.toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
			case MONTHLY -> now.toLocalDate().withDayOfMonth(1);
		};
		ZonedDateTime periodStart = day.atTime(RUN_HOUR, 0).atZone(now.getZone());
		if (now.isBefore(periodStart)) {
			return false;
		}
		return lastRun == null || lastRun.isBefore(periodStart.toInstant());
	}

	record ExpiringLot(String name, String batch, LocalDate expiryDate, BigDecimal available, String unit) {
	}

	record LowStock(String name, BigDecimal available, String unit) {
	}

	record OpenTransport(LocalDate date, String what, BigDecimal open) {
	}

	static String expiringBody(List<ExpiringLot> lots, int days, LocalDate today) {
		StringBuilder text = new StringBuilder("Olá!\n\nMedicamentos vencidos ou que vencem nos próximos " + days
			+ " dias e ainda têm estoque:\n\n");
		for (ExpiringLot lot : lots) {
			long left = java.time.temporal.ChronoUnit.DAYS.between(today, lot.expiryDate());
			text.append("- ").append(lot.name())
				.append(lot.batch() != null && !lot.batch().isBlank() ? " (lote " + lot.batch() + ")" : "")
				.append(": ").append(left < 0 ? "venceu em " : "vence em ").append(lot.expiryDate().format(DATE))
				.append(" · disponível ").append(qty(lot.available(), lot.unit())).append('\n');
		}
		return text.append("\nVeja os detalhes em Estoque.\n\nSistema Salva.").toString();
	}

	static String lowStockBody(List<LowStock> items, int threshold) {
		StringBuilder text = new StringBuilder(threshold <= 0
			? "Olá!\n\nMedicamentos sem estoque disponível (fora os vencidos):\n\n"
			: "Olá!\n\nMedicamentos com " + threshold + " ou menos disponíveis (fora os vencidos):\n\n");
		for (LowStock item : items) {
			text.append("- ").append(item.name()).append(": ")
				.append(item.available().signum() <= 0 ? "sem estoque" : qty(item.available(), item.unit()))
				.append('\n');
		}
		return text.append("\nVeja os detalhes em Estoque.\n\nSistema Salva.").toString();
	}

	static String paymentBody(String fullName, List<OpenTransport> open) {
		String first = fullName == null || fullName.isBlank() ? "" : " " + fullName.trim().split("\s+")[0];
		BigDecimal total = open.stream().map(OpenTransport::open).reduce(BigDecimal.ZERO, BigDecimal::add);
		StringBuilder text = new StringBuilder("Olá" + first + "! Tudo bem?\n\n"
			+ "Identificamos pagamento pendente referente " + (open.size() == 1 ? "ao transporte" : "aos transportes") + ":\n\n");
		for (OpenTransport t : open) {
			text.append("- ").append(t.date().format(DATE))
				.append(t.what() != null && !t.what().isBlank() ? " · " + t.what() : "")
				.append(" · ").append(InvoiceService.money(t.open())).append(" em aberto\n");
		}
		return text.append("\nTotal: ").append(InvoiceService.money(total)).append("\n\n")
			.append("Se o pagamento já foi feito, por favor desconsidere esta mensagem e, se puder, responda com o comprovante.\n\n")
			.append("Obrigado!\nEquipe Salva.").toString();
	}

	record TeamToPay(LocalDate date, String what, List<String> members, BigDecimal total) {
	}

	static String teamToPayBody(List<TeamToPay> transports) {
		BigDecimal total = transports.stream().map(TeamToPay::total).reduce(BigDecimal.ZERO, BigDecimal::add);
		StringBuilder text = new StringBuilder("Olá!\n\nTransportes com a equipe ainda não marcada como paga:\n\n");
		for (TeamToPay t : transports) {
			text.append("- ").append(t.date().format(DATE))
				.append(t.what() != null && !t.what().isBlank() ? " · " + t.what() : "")
				.append(" · ").append(InvoiceService.money(t.total())).append('\n');
			t.members().forEach(m -> text.append("    ").append(m).append('\n'));
		}
		return text.append("\nTotal a pagar: ").append(InvoiceService.money(total)).append("\n\n")
			.append("Depois de pagar, marque \"Equipe paga\" na solicitação.\n\nSistema Salva.").toString();
	}

	private static String qty(BigDecimal value, String unit) {
		return value.stripTrailingZeros().toPlainString() + (unit == null || unit.isBlank() ? "" : " " + unit);
	}
}
