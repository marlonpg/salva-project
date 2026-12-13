package com.salva.project.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.salva.project.backend.api.dto.AgendaItemPayload;
import com.salva.project.backend.api.dto.TransportRequestPayload;
import com.salva.project.backend.api.dto.TransportRequestPaymentPayload;
import com.salva.project.backend.api.dto.TransportRequestTeamPayload;
import com.salva.project.backend.domain.PaymentMethod;
import com.salva.project.backend.domain.Permission;
import com.salva.project.backend.domain.Role;

class RequestVisibilityTest {

	private static final long VET = 7L;
	private static final long DRIVER = 8L;
	private static final long CLIENT = 9L;

	private static TransportRequestPayload request() {
		return new TransportRequestPayload(1L, "DONE", "Thor", "Ana", "123", "ana@x.com", LocalDate.of(2026, 12, 5), null, null,
			new BigDecimal("500"), new BigDecimal("50"), new BigDecimal("20"),
			List.of(new TransportRequestTeamPayload(null, "Vet", Role.VETERINARIAN, new BigDecimal("150"), VET),
				new TransportRequestTeamPayload(null, "Driver", Role.DRIVER, new BigDecimal("100"), DRIVER)),
			List.of(), CLIENT,
			List.of(new TransportRequestPaymentPayload(null, LocalDate.of(2026, 12, 5), new BigDecimal("500"), PaymentMethod.PIX, null)),
			LocalTime.of(9, 30), "Clínica A", "Hospital B", "Thor", "Cão", "11 99999-0000", null, null, null);
	}

	private static Viewer viewer(Long personId, Permission... permissions) {
		Set<Permission> set = permissions.length == 0 ? EnumSet.noneOf(Permission.class) : EnumSet.of(permissions[0], permissions);
		return new Viewer("x@y.com", set, personId);
	}

	@Test
	void fieldRolesSeeOnlyTheirOwnTransports() {
		assertTrue(RequestVisibility.visible(request(), viewer(VET, Permission.REQUESTS_VIEW)));
		assertTrue(RequestVisibility.visible(request(), viewer(CLIENT, Permission.REQUESTS_VIEW)));
		assertFalse(RequestVisibility.visible(request(), viewer(99L, Permission.REQUESTS_VIEW)));
		assertFalse(RequestVisibility.visible(request(), viewer(null, Permission.REQUESTS_VIEW)));
		assertTrue(RequestVisibility.visible(request(), viewer(null, Permission.REQUESTS_VIEW_ALL)));
	}

	@Test
	void withoutFinanceOnlyTheirOwnShareIsLeft() {
		TransportRequestPayload seen = RequestVisibility.redact(request(), viewer(VET, Permission.REQUESTS_VIEW));
		assertNull(seen.amount());
		assertNull(seen.tax());
		assertNull(seen.extraCost());
		assertTrue(seen.payments().isEmpty());
		assertEquals(new BigDecimal("150"), seen.team().get(0).amount());
		assertNull(seen.team().get(1).amount());
		assertEquals("Driver", seen.team().get(1).personName());
	}

	@Test
	void financeSeesEverything() {
		TransportRequestPayload original = request();
		assertSame(original, RequestVisibility.redact(original, viewer(null, Permission.FINANCE_VIEW)));
	}

	@Test
	void clientsHaveNoHistoryOnTheAgenda() {
		LocalDate today = LocalDate.of(2026, 12, 11);
		LocalDate lastMonth = LocalDate.of(2026, 11, 1);
		assertEquals(today, RequestVisibility.agendaStart(lastMonth, today, viewer(CLIENT)));
		assertEquals(lastMonth, RequestVisibility.agendaStart(lastMonth, today, viewer(VET, Permission.REQUESTS_VIEW)));
	}

	@Test
	void agendaNeverCarriesMoneyAndHidesTheTeamFromClients() {
		AgendaItemPayload forClient = RequestVisibility.agendaItem(request(), viewer(CLIENT));
		assertTrue(forClient.team().isEmpty());
		assertTrue(forClient.mine());
		assertEquals("Hospital B", forClient.destinationAddress());

		AgendaItemPayload forStaff = RequestVisibility.agendaItem(request(), viewer(99L, Permission.REQUESTS_VIEW, Permission.REQUESTS_VIEW_ALL));
		assertEquals(List.of("Vet", "Driver"), forStaff.team());
		assertFalse(forStaff.mine());
	}
}
