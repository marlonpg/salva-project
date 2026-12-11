package com.salva.project.backend.api;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.domain.Invoice;
import com.salva.project.backend.domain.Notification;
import com.salva.project.backend.repository.NotificationRepository;

import jakarta.mail.internet.MimeMessage;

/** Notificações: every prepared message, waiting for an admin to approve (send) or discard it. */
@Service
public class NotificationService {

	private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

	private final NotificationRepository repository;
	private final JavaMailSender mailSender;
	private final String from;

	public NotificationService(NotificationRepository repository, JavaMailSender mailSender,
			@Value("${spring.mail.username:}") String from) {
		this.repository = repository;
		this.mailSender = mailSender;
		this.from = from == null ? "" : from.trim();
	}

	public record NotificationPayload(Long id, String kind, String channel, String status, Long personId,
			Long invoiceId, String recipientName, String recipient, String subject, String body, String error,
			Instant createdAt, String reviewedBy, Instant sentAt) {
	}

	public record NotificationUpdate(String recipient, String subject, String body) {
	}

	@Transactional(readOnly = true)
	public List<NotificationPayload> list() {
		return repository.findAllNewestFirst().stream().map(NotificationService::toPayload).toList();
	}

	@Transactional(readOnly = true)
	public long countPending() {
		return repository.countPending();
	}

	@Transactional
	public NotificationPayload update(Long id, NotificationUpdate update) {
		Notification n = editable(id);
		if (update.recipient() != null) {
			n.setRecipient(limit(update.recipient().trim(), 255));
			// a person without an e-mail in Pessoas gets the one typed here, for next month
			if (n.getPerson() != null && EMAIL.matcher(n.getRecipient()).matches()
				&& (n.getPerson().getEmail() == null || n.getPerson().getEmail().isBlank())) {
				n.getPerson().setEmail(n.getRecipient());
			}
		}
		if (update.subject() != null) {
			if (update.subject().isBlank()) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o assunto.");
			}
			n.setSubject(limit(update.subject().trim(), 255));
		}
		if (update.body() != null) {
			if (update.body().isBlank()) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A mensagem está vazia.");
			}
			n.setBody(limit(update.body(), 5000));
		}
		return toPayload(n);
	}

	/**
	 * Approves and sends. A delivery failure is not an error of the call: the message is kept as
	 * FAILED with the reason, so it can be fixed and approved again.
	 */
	@Transactional
	public NotificationPayload send(Long id, String reviewer) {
		Notification n = editable(id);
		if (!EMAIL.matcher(n.getRecipient()).matches()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"Informe um e-mail válido para " + (n.getRecipientName().isBlank() ? "o destinatário" : n.getRecipientName()) + ".");
		}
		n.setReviewedBy(reviewer);
		if (from.isEmpty()) {
			n.setStatus(Notification.Status.FAILED);
			n.setError("O e-mail do sistema não está configurado (SPRING_MAIL_USERNAME no .env).");
			return toPayload(n);
		}
		try {
			MimeMessage message = mailSender.createMimeMessage();
			MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
			helper.setFrom(from, "Equipe Salva");
			helper.setReplyTo(from);
			helper.setTo(n.getRecipient());
			helper.setSubject(n.getSubject());
			helper.setText(n.getBody(), false);
			mailSender.send(message);
		} catch (Exception e) {
			n.setStatus(Notification.Status.FAILED);
			n.setError(limit("Falha ao enviar: " + e.getMessage(), 1000));
			return toPayload(n);
		}
		n.setStatus(Notification.Status.SENT);
		n.setError(null);
		n.setSentAt(Instant.now());
		Invoice invoice = n.getInvoice();
		if (invoice != null && invoice.getStatus() == Invoice.Status.PENDING) {
			invoice.setStatus(Invoice.Status.REQUESTED);
		}
		return toPayload(n);
	}

	/** Not sent. The invoice it was about stays listed, so it can still be collected another way. */
	@Transactional
	public NotificationPayload discard(Long id, String reviewer) {
		Notification n = editable(id);
		n.setStatus(Notification.Status.DISCARDED);
		n.setReviewedBy(reviewer);
		return toPayload(n);
	}

	private Notification editable(Long id) {
		Notification n = repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Notificação não encontrada."));
		if (n.getStatus() == Notification.Status.SENT || n.getStatus() == Notification.Status.DISCARDED) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Esta notificação já foi "
				+ (n.getStatus() == Notification.Status.SENT ? "enviada." : "descartada."));
		}
		return n;
	}

	private static NotificationPayload toPayload(Notification n) {
		return new NotificationPayload(n.getId(), n.getKind().name(), n.getChannel().name(), n.getStatus().name(),
			n.getPerson() == null ? null : n.getPerson().getId(), n.getInvoice() == null ? null : n.getInvoice().getId(),
			n.getRecipientName(), n.getRecipient(), n.getSubject(), n.getBody(), n.getError(), n.getCreatedAt(),
			n.getReviewedBy(), n.getSentAt());
	}

	private static String limit(String value, int max) {
		return value.length() > max ? value.substring(0, max) : value;
	}
}
