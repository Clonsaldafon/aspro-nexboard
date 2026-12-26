class Problem(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message


def missing():
    return Problem(404, "not_found", "Объект недоступен")


def forbidden():
    return Problem(403, "forbidden", "Недостаточно прав")


def invalid():
    return Problem(422, "validation_error", "Проверьте введённые данные")


def stale():
    return Problem(409, "stale_version", "Данные изменились. Обновите страницу.")
