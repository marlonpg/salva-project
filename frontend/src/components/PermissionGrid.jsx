import { impliedView, permissionGroups } from "../lib/permissions";

/**
 * One row per area with "Ver" / "Editar" checkboxes.
 *  - isOn(permission): checked?
 *  - onToggle(permission, nextValue)
 *  - customized(permission): show the "personalizado" marker (user exceptions)
 * "Editar" includes "Ver", so Ver is shown checked and locked while Editar is on.
 */
export default function PermissionGrid({ isOn, onToggle, disabled = false, customized = () => false }) {
  const cell = (permission, editOn) => {
    if (!permission) return <td className="perm-cell perm-na" aria-hidden="true">–</td>;
    const includedByEdit = editOn && Object.values(impliedView).includes(permission);
    const checked = includedByEdit || isOn(permission);
    return (
      <td className="perm-cell">
        <label className={`perm-check${customized(permission) ? " perm-custom" : ""}`}>
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled || includedByEdit}
            onChange={(e) => onToggle(permission, e.target.checked)}
          />
          {customized(permission) && <span className="perm-dot" title="Diferente do perfil">●</span>}
        </label>
      </td>
    );
  };

  return (
    <table className="perm-grid">
      <thead>
        <tr>
          <th>Área</th>
          <th className="perm-cell">Ver</th>
          <th className="perm-cell">Editar</th>
        </tr>
      </thead>
      <tbody>
        {permissionGroups.map((group) => {
          const editOn = Boolean(group.edit && group.view && isOn(group.edit));
          return (
            <tr key={group.area} className={group.admin ? "perm-admin" : undefined}>
              <th scope="row">
                {group.area}
                {group.hint && <small>{group.hint}</small>}
              </th>
              {group.view ? cell(group.view, editOn) : <td className="perm-cell perm-na" aria-hidden="true">–</td>}
              {cell(group.edit, false)}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
