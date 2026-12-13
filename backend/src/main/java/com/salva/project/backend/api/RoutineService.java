package com.salva.project.backend.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.domain.Medication;
import com.salva.project.backend.domain.Notification;
import com.salva.project.backend.domain.Person;
import com.salva.project.backend.domain.RequestStatus;
import com.salva.project.backend.domain.Routine;
import com.salva.project.backend.domain.StatusKind;
import com.salva.project.backend.domain.TransportRequest;
import com.salva.project.backend.domain.TransportRequestPayment;
import com.salva.project.backend.repository.MedicationRepository;
import com.salva.project.backend.repository.NotificationRepository;
import com.salva.project.backend.repository.RequestStatusRepository;
import com.salva.project.backend.repository.RoutineRepository;
import com.salva.project.backend.repository.TransportRequestRepository;

/**
 * The automatic checks behind the Rotinas tab. Each run only PREPARES messages: they wait in
 * Notificações for someone to send or discard, exactly like the notas fiscais. Running again
 * refreshes a message still waiting instead of adding a duplicate.
 */
@Service
public class RoutineService {

	private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

	public record RoutinePayload(String code, boolean enabled, String frequency, Integer threshold, String recipient,
		Instant lastRunAt, String lastResult) {
	}

	public record RoutineUpdate(Boolean enabled, String frequency, Integer threshold, String recipient) {
	}

	private final RoutineRepository routines;
	private final NotificationRepository notifications;
	private final MedicationRepository medications;
	private final MedicationService medicationService;
	private final TransportRequestRepository requests;
	private final RequestStatusRepository statuses;
	private final InvoiceService invoices;
	private final AccessService access;
	private final ZoneId zone;
	private final TransactionTemplate tx;

	public RoutineService(PlatformTransactionManager transactions, RoutineRepository routines, NotificationRepository notifications, MedicationRepository medications,
			MedicationService medicationService, TransportRequestRepository requests, RequestStatusRepository statuses,
			InvoiceService invoices, AccessService access, @Value("${app.invoices.zone:America/Sao_Paulo}") String zone) {
		this.routines = routines;
		this.notifications = notifications;
		this.medications = medications;
		this.medicationService = medicationService;
		this.requests = requests;
		this.statuses = statuses;
		this.invoices = invoices;
		this.access = access;
		this.zone = ZoneId.of(zone);
		this.tx = new TransactionTemplate(transactions);
	}

	@Transactional(readOnly = true)
	public List<RoutinePayload> list() {
		return routines.findAll().stream()
			.sorted(Comparator.comparing(Routine::getCode))
			.map(RoutineService::toPayload)
			.toList();
	}

	@Transactional
	public RoutinePayload update(String code, RoutineUpdate update) {
		Routine routine = routine(code);
		if (update.enabled() != null) {
			routine.setEnabled(update.enabled());
		}
		if (update.frequency() != null) {
			if (routine.getCode() == Routine.Code.INVOICE_REQUESTS) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Os pedidos de nota fiscal são sempre mensais.");
			}
			routine.setFrequency(parse(Routine.Frequency.class, update.frequency(), "Frequência inválida."));
		}
		if (update.threshold() != null) {
			if (update.threshold() < 0 || update.threshold() > 365) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use um número entre 0 e 365.");
			}
			routine.setThreshold(update.threshold());
		}
		if (update.recipient() != null) {
			String recipient = update.recipient().trim();
			if (!recipient.isEmpty() && !EMAIL.matcher(recipient).matches()) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe um e-mail válido (ou deixe vazio).");
			}
			routine.setRecipient(recipient.isEmpty() ? null : recipient);
		}
		return toPayload(routine);
	}

	/** Runs it now, whatever the schedule (also when turned off: "Rodar agora" is explicit). */
	public RoutinePayload runNow(String code) {
		Routine.Code parsed = routine(code).getCode();
		execute(parsed);
		return tx.execute(s -> toPayload(routines.findById(parsed).orElseThrow()));
	}

	/** Called by the scheduler: runs every enabled routine whose period has not been covered yet. */
	public void runDue() {
		ZonedDateTime now = ZonedDateTime.now(zone);
		List<Routine.Code> due = tx.execute(s -> routines.findAll().stream()
			.filter(r -> r.isEnabled() && RoutineMessages.due(r.getFrequency(), r.getLastRunAt(), now))
			.map(Routine::getCode)
			.toList());
		due.forEach(this::execute);
	}

	/** Each run in its own transaction: one failing routine never undoes another, and the failure is recorded. */
	private void execute(Routine.Code code) {
		String result;
		try {
			result = tx.execute(s -> {
				Routine routine = routines.findById(code).orElseThrow();
				return switch (code) {
					case INVOICE_REQUESTS -> invoiceRequests();
					case STOCK_EXPIRING -> stockExpiring(routine);
					case STOCK_LOW -> stockLow(routine);
					case PAYMENT_OVERDUE -> paymentOverdue(routine);
					case TEAM_TO_PAY -> teamToPay(routine);
				};
			});
		} catch (RuntimeException e) {
			result = "Falhou: " + e.getMessage();
		}
		String recorded = result == null ? "" : result.length() > 500 ? result.substring(0, 500) : result;
		tx.executeWithoutResult(s -> {
			Routine routine = routines.findById(code).orElseThrow();
			routine.setLastRunAt(Instant.now());
			routine.setLastResult(recorded);
		});
	}

	/* ------------------------------------------------------------ the routines */

	private String invoiceRequests() {
		YearMonth month = invoices.lastClosedMonth();
		if (invoices.prepared(month)) {
			return "Pedidos de " + InvoiceService.monthName(month) + " já preparados.";
		}
		InvoiceService.PrepareResult r = invoices.prepare(month);
		return r.created() + " pedido(s) de nota de " + InvoiceService.monthName(month) + " preparado(s)"
			+ (r.withoutEmail() > 0 ? ", " + r.withoutEmail() + " sem e-mail" : "") + ".";
	}

	private String stockExpiring(Routine routine) {
		int days = routine.getThreshold() == null ? 30 : routine.getThreshold();
		LocalDate today = LocalDate.now(zone);
		List<RoutineMessages.ExpiringLot> lots = new ArrayList<>();
		for (Medication m : medications.findAllByOrderByNameAscExpiryDateAsc()) {
			if (m.getExpiryDate() == null || m.getExpiryDate().isAfter(today.plusDays(days))) {
				continue;
			}
			BigDecimal available = medicationService.available(m, null);
			if (available.signum() > 0) {
				lots.add(new RoutineMessages.ExpiringLot(m.getName(), m.getBatchNumber(), m.getExpiryDate(), available, m.getUnit()));
			}
		}
		if (lots.isEmpty()) {
			return "Nada vencendo nos próximos " + days + " dias.";
		}
		upsertInternal(routine, Notification.Kind.STOCK_EXPIRING, "Estoque: " + lots.size() + " lote(s) vencendo",
			RoutineMessages.expiringBody(lots, days, today));
		return lots.size() + " lote(s) vencendo: mensagem preparada.";
	}

	private String stockLow(Routine routine) {
		int threshold = routine.getThreshold() == null ? 0 : routine.getThreshold();
		LocalDate today = LocalDate.now(zone);
		// per medication name (all of its lots), not counting expired lots
		Map<String, BigDecimal> available = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
		Map<String, String> units = new LinkedHashMap<>();
		Map<String, String> names = new LinkedHashMap<>();
		for (Medication m : medications.findAllByOrderByNameAscExpiryDateAsc()) {
			String key = m.getName().trim().toLowerCase(Locale.ROOT);
			names.putIfAbsent(key, m.getName().trim());
			units.putIfAbsent(key, m.getUnit());
			BigDecimal left = m.getExpiryDate() != null && m.getExpiryDate().isBefore(today)
				? BigDecimal.ZERO
				: medicationService.available(m, null).max(BigDecimal.ZERO);
			available.merge(key, left, BigDecimal::add);
		}
		List<RoutineMessages.LowStock> low = available.entrySet().stream()
			.filter(e -> e.getValue().compareTo(BigDecimal.valueOf(threshold)) <= 0)
			.map(e -> new RoutineMessages.LowStock(names.get(e.getKey()), e.getValue(), units.get(e.getKey())))
			.toList();
		if (low.isEmpty()) {
			return threshold <= 0 ? "Nenhum medicamento sem estoque." : "Nenhum medicamento com " + threshold + " ou menos.";
		}
		upsertInternal(routine, Notification.Kind.STOCK_LOW,
			"Estoque: " + low.size() + " medicamento(s) " + (threshold <= 0 ? "sem estoque" : "acabando"),
			RoutineMessages.lowStockBody(low, threshold));
		return low.size() + " medicamento(s) " + (threshold <= 0 ? "sem estoque" : "acabando") + ": mensagem preparada.";
	}

	private String paymentOverdue(Routine routine) {
		int days = routine.getThreshold() == null ? 7 : routine.getThreshold();
		LocalDate limit = LocalDate.now(zone).minusDays(days);
		Set<String> waitingForMoney = statuses.findAll().stream()
			.filter(s -> s.getKind() == StatusKind.PAYMENT_PENDING)
			.map(RequestStatus::getCode)
			.collect(Collectors.toSet());

		Map<String, List<TransportRequest>> byClient = new LinkedHashMap<>();
		requests.findAll().stream()
			.filter(r -> r.getApproval() == null && waitingForMoney.contains(r.getStatus()))
			.filter(r -> r.getServiceDate() != null && !r.getServiceDate().isAfter(limit))
			.filter(r -> openBalance(r).signum() > 0)
			.sorted(Comparator.comparing(TransportRequest::getServiceDate))
			.forEach(r -> byClient.computeIfAbsent(clientKey(r), k -> new ArrayList<>()).add(r));
		if (byClient.isEmpty()) {
			return "Nenhum pagamento atrasado há mais de " + days + " dias.";
		}

		List<Notification> open = notifications.findOpenByKind(Notification.Kind.PAYMENT_REMINDER);
		int withoutEmail = 0;
		for (List<TransportRequest> list : byClient.values()) {
			TransportRequest first = list.get(0);
			Person person = first.getRequesterPerson();
			String recipient = ClientRequestService.recipientFor(first);
			Notification n = open.stream()
				.filter(x -> person != null ? x.getPerson() != null && person.getId().equals(x.getPerson().getId())
					: x.getPerson() == null && Objects.equals(x.getRecipientName(), first.getRequester()))
				.findFirst()
				.orElseGet(Notification::new);
			if (n.getId() == null) {
				n.setKind(Notification.Kind.PAYMENT_REMINDER);
				n.setChannel(Notification.Channel.EMAIL);
				n.setPerson(person);
				n.setRecipientName(first.getRequester());
				n.setRecipient(recipient);
			}
			n.setSubject("Pagamento pendente - Equipe Salva");
			n.setBody(RoutineMessages.paymentBody(first.getRequester(), list.stream()
				.map(r -> new RoutineMessages.OpenTransport(r.getServiceDate(),
					r.getPatientName() != null ? r.getPatientName() : r.getDescription(), openBalance(r)))
				.toList()));
			notifications.save(n);
			if (n.getRecipient().isBlank()) {
				withoutEmail++;
			}
		}
		return byClient.size() + " cliente(s) com pagamento atrasado: mensagens preparadas"
			+ (withoutEmail > 0 ? " (" + withoutEmail + " sem e-mail)" : "") + ".";
	}

	private String teamToPay(Routine routine) {
		int days = routine.getThreshold() == null ? 1 : routine.getThreshold();
		LocalDate limit = LocalDate.now(zone).minusDays(days);
		List<RoutineMessages.TeamToPay> list = requests.findAll().stream()
			.filter(r -> r.getApproval() == null && r.getTeamPaidOn() == null && !r.getTeam().isEmpty())
			.filter(r -> r.getServiceDate() != null && !r.getServiceDate().isAfter(limit))
			.sorted(Comparator.comparing(TransportRequest::getServiceDate))
			.map(r -> new RoutineMessages.TeamToPay(r.getServiceDate(),
				r.getPatientName() != null ? r.getPatientName() : r.getDescription(),
				r.getTeam().stream()
					.map(m -> m.getPersonName() + ": " + InvoiceService.money(m.getAmount() == null ? BigDecimal.ZERO : m.getAmount()))
					.toList(),
				r.getTeam().stream().map(m -> m.getAmount() == null ? BigDecimal.ZERO : m.getAmount())
					.reduce(BigDecimal.ZERO, BigDecimal::add)))
			.toList();
		if (list.isEmpty()) {
			return "Nenhuma equipe a pagar.";
		}
		upsertInternal(routine, Notification.Kind.TEAM_TO_PAY, "Equipe a pagar: " + list.size() + " transporte(s)",
			RoutineMessages.teamToPayBody(list));
		return list.size() + " transporte(s) com equipe a pagar: mensagem preparada.";
	}

	/* ------------------------------------------------------------ helpers */

	/** Internal alerts: one waiting message per kind, refreshed on every run. */
	private void upsertInternal(Routine routine, Notification.Kind kind, String subject, String body) {
		Notification n = notifications.findOpenByKind(kind).stream().findFirst().orElseGet(Notification::new);
		if (n.getId() == null) {
			n.setKind(kind);
			n.setChannel(Notification.Channel.EMAIL);
			n.setRecipientName("Administração");
		}
		n.setRecipient(internalRecipient(routine));
		n.setSubject(subject);
		n.setBody(body);
		notifications.save(n);
	}

	private String internalRecipient(Routine routine) {
		if (routine.getRecipient() != null && !routine.getRecipient().isBlank()) {
			return routine.getRecipient();
		}
		return access.serverAdminEmails().stream().findFirst().orElse("");
	}

	private static BigDecimal openBalance(TransportRequest r) {
		BigDecimal paid = r.getPayments().stream().map(TransportRequestPayment::getAmount)
			.filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
		return (r.getAmount() == null ? BigDecimal.ZERO : r.getAmount()).subtract(paid);
	}

	private static String clientKey(TransportRequest r) {
		return r.getRequesterPerson() != null ? "p" + r.getRequesterPerson().getId() : "n" + r.getRequester().trim().toLowerCase(Locale.ROOT);
	}

	private Routine routine(String code) {
		Routine.Code parsed = parse(Routine.Code.class, code, "Rotina desconhecida.");
		return routines.findById(parsed)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Rotina não encontrada."));
	}

	private static <E extends Enum<E>> E parse(Class<E> type, String value, String error) {
		try {
			return Enum.valueOf(type, value.trim().toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException | NullPointerException e) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, error);
		}
	}

	private static RoutinePayload toPayload(Routine r) {
		return new RoutinePayload(r.getCode().name(), r.isEnabled(), r.getFrequency().name(), r.getThreshold(),
			r.getRecipient(), r.getLastRunAt(), r.getLastResult());
	}
}
